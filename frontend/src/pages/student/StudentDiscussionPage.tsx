import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  MessageSquare, UserCheck, Plus, ThumbsUp, MessageCircle, Send,
  HelpCircle, AlertCircle, Trash2, Image as ImageIcon, Link as LinkIcon, X, ExternalLink
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { dataService } from '../../services/dataService';
import { storageService } from '../../services/firebase/storageService';
import { auth } from '../../services/firebase/firebaseClient';
import type { DiscussionPost, DiscussionReply, MentorRequest, Course } from '../../types';

export const StudentDiscussionPage: React.FC = () => {
  const { currentUser } = useAuth();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'general' | 'mentor'>(() =>
    searchParams.get('tab') === 'mentor' ? 'mentor' : 'general'
  );

  // General Discussion State
  const [discussions, setDiscussions] = useState<DiscussionPost[]>([]);
  const [selectedPost, setSelectedPost] = useState<DiscussionPost | null>(null);
  const [postReplies, setPostReplies] = useState<DiscussionReply[]>([]);
  const [showNewPostModal, setShowNewPostModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newPostImageFile, setNewPostImageFile] = useState<File | null>(null);
  const [newPostLink, setNewPostLink] = useState('');

  const [replyInput, setReplyInput] = useState('');
  const [inlineReplyPostId, setInlineReplyPostId] = useState<string | null>(null);
  const [showReplyAttachMenu, setShowReplyAttachMenu] = useState(false);
  const [replyImageFile, setReplyImageFile] = useState<File | null>(null);
  const [replyLink, setReplyLink] = useState('');
  const [showReplyLinkInput, setShowReplyLinkInput] = useState(false);

  // Action loading & feedback state (prevents duplicate submissions & exposes errors)
  const [actionError, setActionError] = useState<string | null>(null);
  const [isCreatingPost, setIsCreatingPost] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [deletingReplyId, setDeletingReplyId] = useState<string | null>(null);
  const [isSendingMentorReply, setIsSendingMentorReply] = useState(false);
  const [likingPostId, setLikingPostId] = useState<string | null>(null);

  // Request a Mentor State
  const [mentorRequests, setMentorRequests] = useState<MentorRequest[]>([]);
  const [showMentorModal, setShowMentorModal] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [doubtTopic, _setDoubtTopic] = useState('');
  const [doubtTitle, setDoubtTitle] = useState('');
  const [doubtDescription, setDoubtDescription] = useState('');
  const [codeSnippet, setCodeSnippet] = useState('');
  const [mentorPriority, _setMentorPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [selectedRequest, setSelectedRequest] = useState<MentorRequest | null>(null);
  const [mentorReplyInput, setMentorReplyInput] = useState('');

  const selectedPostIdRef = useRef<string | null>(null);
  const selectedRequestIdRef = useRef<string | null>(null);

  const [isLoadingDiscussions, setIsLoadingDiscussions] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreDiscussions, setHasMoreDiscussions] = useState(() => dataService.getHasMoreDiscussions());
  const [quotaWarning, setQuotaWarning] = useState<string | null>(null);

  useEffect(() => {
    selectedPostIdRef.current = selectedPost?.id || null;
  }, [selectedPost?.id]);

  useEffect(() => {
    selectedRequestIdRef.current = selectedRequest?.id || null;
  }, [selectedRequest?.id]);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      setIsLoadingDiscussions(true);
      try {
        const res = await dataService.fetchDiscussionsPage(10, false);
        if (!active) return;
        setDiscussions(res.discussions);
        setHasMoreDiscussions(res.hasMore);
        if (res.quotaLimited) {
          setQuotaWarning('Discussion service is temporarily busy due to free-tier daily quota limits. Showing cached discussions.');
        } else {
          setQuotaWarning(null);
        }
      } catch (err: any) {
        if (!active) return;
        setActionError(err?.message || 'Unable to load discussions right now.');
      } finally {
        if (active) setIsLoadingDiscussions(false);
      }
    };

    void loadInitial();
    if (activeTab === 'mentor') {
      void dataService.syncMentorRequestsFromSupabase();
      void dataService.syncMentorRequestRepliesFromSupabase();
      void dataService.syncCoursesFromSupabase();
    }

    const refresh = () => {
      const nextDiscussions = dataService.getDiscussions();
      setDiscussions(nextDiscussions);
      setHasMoreDiscussions(dataService.getHasMoreDiscussions());

      const curPostId = selectedPostIdRef.current;
      if (curPostId) {
        const refreshedPost = nextDiscussions.find(p => p.id === curPostId) || null;
        setSelectedPost(refreshedPost);
        setPostReplies(refreshedPost ? dataService.getDiscussionReplies(curPostId) : []);
      }

      if (currentUser) {
        const nextRequests = dataService.getMentorRequests(currentUser.id);
        setMentorRequests(nextRequests);
        setCourses(dataService.getEnrolledCoursesForStudent(currentUser.id));

        const curReqId = selectedRequestIdRef.current;
        if (curReqId) {
          const refreshedReq = nextRequests.find(r => r.id === curReqId) || null;
          setSelectedRequest(refreshedReq);
        }
      }
    };

    refresh();
    const unsub = dataService.subscribe(refresh);
    return () => {
      active = false;
      unsub();
    };
  }, [currentUser, activeTab]);

  const handleLoadMoreDiscussions = async () => {
    if (isLoadingMore || !hasMoreDiscussions) return;
    setIsLoadingMore(true);
    try {
      const res = await dataService.fetchDiscussionsPage(10, true);
      setDiscussions(res.discussions);
      setHasMoreDiscussions(res.hasMore);
      if (res.quotaLimited) {
        setQuotaWarning('Discussion service is temporarily busy due to free-tier daily quota limits. Showing cached discussions.');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Unable to load more discussions.');
    } finally {
      setIsLoadingMore(false);
    }
  };

  // Deep-link via notification URL parameters (?tab=...&post=...&request=...)
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const postIdParam = searchParams.get('post');
    const reqIdParam = searchParams.get('request');

    if (tabParam === 'mentor' || reqIdParam) {
      setActiveTab('mentor');
    } else if (tabParam === 'general' || postIdParam) {
      setActiveTab('general');
    }

    if (postIdParam && discussions.length > 0) {
      const targetPost = discussions.find(p => p.id === postIdParam);
      if (targetPost) {
        setSelectedPost(targetPost);
        setPostReplies(dataService.getDiscussionReplies(targetPost.id));
      }
    }

    if (reqIdParam && mentorRequests.length > 0) {
      const targetReq = mentorRequests.find(r => r.id === reqIdParam);
      if (targetReq) {
        setSelectedRequest(targetReq);
      }
    }
  }, [searchParams, discussions, mentorRequests]);

  useEffect(() => {
    if (selectedPost) {
      setPostReplies(dataService.getDiscussionReplies(selectedPost.id));
    } else {
      setPostReplies([]);
    }
  }, [selectedPost]);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim() || isCreatingPost) return;

    setIsCreatingPost(true);
    setActionError(null);
    try {
      let attachmentUrl: string | undefined;
      let attachmentName: string | undefined;
      if (newPostImageFile) {
        const uploaded = await storageService.uploadDiscussionImage(newPostImageFile);
        if (!uploaded.success) {
          throw new Error(uploaded.error || 'Failed to upload discussion image.');
        }
        attachmentUrl = uploaded.url;
        attachmentName = uploaded.fileName;
      }

      const created = await dataService.createDiscussionPost({
        title: newTitle.trim(),
        content: newContent.trim(),
        category: 'general',
        author_id: currentUser?.id,
        author_name: currentUser?.full_name,
        author_avatar: currentUser?.avatar_url,
        attachment_url: attachmentUrl,
        attachment_name: attachmentName,
        link_url: newPostLink.trim() || undefined,
        tags: ['SkillNova']
      });

      setNewTitle('');
      setNewContent('');
      setNewPostImageFile(null);
      setNewPostLink('');
      setShowNewPostModal(false);
      setSelectedPost(created);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to publish discussion. Please try again.');
    } finally {
      setIsCreatingPost(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent, targetPostOverride?: DiscussionPost) => {
    e.preventDefault();
    const targetPost = targetPostOverride || selectedPost;
    if (!replyInput.trim() || !targetPost || isSendingReply) return;

    setIsSendingReply(true);
    setActionError(null);
    try {
      let attachmentUrl: string | undefined;
      let attachmentName: string | undefined;
      if (replyImageFile) {
        const uploaded = await storageService.uploadDiscussionImage(replyImageFile);
        if (!uploaded.success) {
          throw new Error(uploaded.error || 'Failed to upload reply image.');
        }
        attachmentUrl = uploaded.url;
        attachmentName = uploaded.fileName;
      }

      await dataService.addDiscussionReply({
        post_id: targetPost.id,
        content: replyInput.trim(),
        author_id: currentUser?.id,
        author_name: currentUser?.full_name,
        author_avatar: currentUser?.avatar_url,
        author_role: currentUser?.role || 'student',
        attachment_url: attachmentUrl,
        attachment_name: attachmentName,
        link_url: replyLink.trim() || undefined
      });

      setReplyInput('');
      setReplyImageFile(null);
      setReplyLink('');
      setShowReplyAttachMenu(false);
      setShowReplyLinkInput(false);
      setInlineReplyPostId(null);
      setSelectedPost(targetPost);
      setPostReplies(dataService.getDiscussionReplies(targetPost.id));
    } catch (err: any) {
      setActionError(err?.message || 'Failed to send reply. Please try again.');
    } finally {
      setIsSendingReply(false);
    }
  };

  const handleLikePost = async (postId: string) => {
    if (!currentUser || likingPostId === postId) return;
    setLikingPostId(postId);
    setActionError(null);
    try {
      await dataService.toggleLikeDiscussion(postId, currentUser.id);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update like right now.');
    } finally {
      setLikingPostId(null);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!window.confirm('Delete this discussion thread and all of its replies permanently?')) return;
    setActionError(null);
    try {
      await dataService.deleteDiscussionPost(postId);
      if (selectedPost?.id === postId) {
        setSelectedPost(null);
        setPostReplies([]);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Failed to delete discussion.');
    }
  };

  const handleDeleteReply = async (replyId: string) => {
    if (deletingReplyId === replyId) return;
    if (!window.confirm('Delete this reply?')) return;
    setDeletingReplyId(replyId);
    setActionError(null);
    try {
      await dataService.deleteDiscussionReply(replyId);
      if (selectedPost) {
        setPostReplies(dataService.getDiscussionReplies(selectedPost.id));
      }
    } catch (err: any) {
      setActionError(err?.message || 'Failed to delete reply.');
    } finally {
      setDeletingReplyId(null);
    }
  };

  const handleCreateMentorRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doubtTitle.trim() || !doubtDescription.trim() || !selectedCourseId) return;

    const course = courses.find(c => c.id === selectedCourseId);
    setActionError(null);
    try {
      const created = await dataService.createMentorRequest({
        student_id: currentUser?.id,
        student_name: currentUser?.full_name,
        student_email: currentUser?.email,
        course_id: selectedCourseId,
        course_title: course?.title || 'Enrolled Course',
        topic_title: doubtTopic || 'Course Curriculum',
        assigned_mentor_name: course?.mentor_name || 'Assigned Mentor',
        doubt_title: doubtTitle,
        doubt_description: doubtDescription,
        code_snippet: codeSnippet || undefined,
        priority: mentorPriority
      });

      setDoubtTitle('');
      setDoubtDescription('');
      setCodeSnippet('');
      setShowMentorModal(false);
      setSelectedRequest(created);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to submit mentor request.');
    }
  };

  const handleSendMentorReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mentorReplyInput.trim() || !selectedRequest || isSendingMentorReply) return;

    setIsSendingMentorReply(true);
    setActionError(null);
    try {
      const updated = await dataService.addMentorRequestReply({
        request_id: selectedRequest.id,
        content: mentorReplyInput.trim(),
        author_id: currentUser?.id,
        author_name: currentUser?.full_name,
        author_role: currentUser?.role || 'student'
      });

      if (updated) {
        setSelectedRequest(updated);
      }
      setMentorReplyInput('');
    } catch (err: any) {
      setActionError(err?.message || 'Failed to send reply.');
    } finally {
      setIsSendingMentorReply(false);
    }
  };

  const filteredDiscussions = discussions;

  return (
    <div className="space-y-6 animate-fadeIn max-w-6xl mx-auto text-slate-900 dark:text-white">
      {/* Header and Channel Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            Discussion Room
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#9BAAC2] mt-0.5">
            Collaborate with fellow engineers in General Discussion or consult faculty in private Request a Mentor.
          </p>
        </div>

        {/* Channel Selection Toggle */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#0B1530] border border-slate-200 dark:border-white/10 rounded-2xl">
          <button
            onClick={() => setActiveTab('general')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'general'
                ? 'bg-white dark:bg-[#15233A] text-[#176BFF] dark:text-[#00D1FF] shadow-sm border border-slate-200 dark:border-white/10'
                : 'text-slate-600 dark:text-[#9BAAC2] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MessageSquare className="w-4 h-4 text-[#176BFF] dark:text-[#00D1FF]" />
            <span>General Discussion</span>
          </button>

          <button
            onClick={() => setActiveTab('mentor')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'mentor'
                ? 'bg-white dark:bg-[#15233A] text-[#00A3FF] dark:text-[#00D1FF] shadow-sm border border-slate-200 dark:border-white/10'
                : 'text-slate-600 dark:text-[#9BAAC2] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <UserCheck className="w-4 h-4 text-[#00A3FF] dark:text-[#00D1FF]" />
            <span>Request a Mentor</span>
            {mentorRequests.filter(r => r.status === 'in_progress').length > 0 && (
              <span className="w-2 h-2 rounded-full bg-[#00A3FF] animate-ping" />
            )}
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button type="button" onClick={() => setActionError(null)} className="text-[11px] font-bold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* ================= CHANNEL A: GENERAL DISCUSSION (Single-Column Thread Layout) ================= */}
      {activeTab === 'general' && (
        <div className="space-y-4">
          {quotaWarning && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{quotaWarning}</span>
            </div>
          )}

          {/* Discussion Posts Feed */}
          <div className="space-y-4">
            {/* Header Action Bar */}
            <div className="flex items-center justify-between gap-3 bg-white dark:bg-[#0B1530] p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                All Discussions ({filteredDiscussions.length})
              </span>

              <button
                onClick={() => setShowNewPostModal(true)}
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#176BFF] to-[#00A3FF] hover:from-[#1358d4] hover:to-[#008fdb] text-white text-xs font-bold shadow-md shadow-[#00A3FF]/20 flex items-center gap-1.5 shrink-0 transition"
              >
                <Plus className="w-4 h-4" />
                <span>Start Discussion</span>
              </button>
            </div>

            {/* Posts List */}
            {isLoadingDiscussions && filteredDiscussions.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-[#0B1530] rounded-2xl border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#9BAAC2]">
                Loading discussions...
              </div>
            ) : filteredDiscussions.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-[#0B1530] rounded-2xl border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#9BAAC2]">
                No discussions yet. Be the first to start a conversation!
              </div>
            ) : (
              filteredDiscussions.map(post => {
                const isSelected = selectedPost?.id === post.id;
                const isInlineOpen = inlineReplyPostId === post.id;
                const hasLiked = currentUser ? post.liked_by_user_ids.includes(currentUser.id) : false;
                const inlineReplies = isInlineOpen ? dataService.getDiscussionReplies(post.id) : [];

                return (
                  <div
                    key={post.id}
                    onClick={() => setSelectedPost(post)}
                    className={`p-5 rounded-2xl border transition-all cursor-pointer bg-white dark:bg-[#0B1530] shadow-xs ${
                      isSelected
                        ? 'border-[#176BFF] dark:border-[#00A3FF] shadow-md ring-2 ring-[#00A3FF]/15'
                        : 'border-slate-200 dark:border-white/10 hover:border-[#00A3FF]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={post.author_avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100'}
                          alt={post.author_name}
                          className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-white/10"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {post.author_name}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-[#9BAAC2]">
                            {new Date(post.created_at).toLocaleDateString()}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {(currentUser?.id === post.author_id || auth.currentUser?.uid === post.author_id || currentUser?.role === 'admin' || currentUser?.role === 'sub_admin') && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeletePost(post.id);
                            }}
                            title="Delete discussion"
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-3">
                      {post.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2 leading-relaxed">
                      {post.content}
                    </p>

                    {(post.attachment_url || post.link_url) && (
                      <div className="mt-3 space-y-2" onClick={(e) => e.stopPropagation()}>
                        {post.attachment_url && (
                          <img
                            src={post.attachment_url}
                            alt={post.attachment_name || 'Attachment'}
                            className="max-h-48 rounded-xl border border-slate-200 dark:border-white/10 object-cover"
                          />
                        )}
                        {post.link_url && (
                          <a
                            href={post.link_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EAF3FF] dark:bg-[#00A8FF]/15 text-[#176BFF] dark:text-[#00E5FF] text-[11px] font-semibold hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span className="truncate max-w-[240px]">{post.link_url}</span>
                          </a>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-4 mt-4 pt-3 border-t border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#9BAAC2]">
                      <div className="flex items-center gap-4">
                        <button
                          type="button"
                          disabled={likingPostId === post.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleLikePost(post.id);
                          }}
                          className={`flex items-center gap-1.5 font-semibold transition disabled:opacity-60 ${
                            hasLiked ? 'text-[#176BFF] dark:text-[#00D1FF]' : 'hover:text-[#176BFF] dark:hover:text-[#00D1FF]'
                          }`}
                        >
                          <ThumbsUp className={`w-3.5 h-3.5 ${hasLiked ? 'fill-current' : ''}`} />
                          <span>{post.likes_count} Likes</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const nextOpen = isInlineOpen ? null : post.id;
                            setSelectedPost(post);
                            setInlineReplyPostId(nextOpen);
                            setShowReplyAttachMenu(false);
                            if (nextOpen) {
                              void dataService.fetchRepliesForPost(post.id);
                            }
                          }}
                          className="flex items-center gap-1.5 font-semibold text-[#176BFF] dark:text-[#00D1FF] hover:underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{post.replies_count} Replies • Reply</span>
                        </button>
                      </div>
                    </div>

                    {/* Inline Compact Reply Composer & Thread (directly below this discussion) */}
                    {isInlineOpen && (
                      <div
                        className="mt-4 pt-4 border-t border-slate-200 dark:border-white/10 space-y-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            Thread ({inlineReplies.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setInlineReplyPostId(null)}
                            className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Close</span>
                          </button>
                        </div>

                        {inlineReplies.length > 0 && (
                          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                            {inlineReplies.map((reply) => (
                              <div
                                key={reply.id}
                                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-[11px] text-slate-900 dark:text-white">
                                    {reply.author_name}
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[10px] text-slate-500 dark:text-[#9BAAC2]">
                                      {new Date(reply.created_at).toLocaleDateString()}
                                    </span>
                                    {(currentUser?.id === reply.author_id || auth.currentUser?.uid === reply.author_id || currentUser?.role === 'admin' || currentUser?.role === 'sub_admin') && (
                                      <button
                                        type="button"
                                        disabled={deletingReplyId === reply.id}
                                        onClick={() => void handleDeleteReply(reply.id)}
                                        title="Delete reply"
                                        aria-label="Delete reply"
                                        className="text-slate-400 hover:text-rose-500 disabled:opacity-50 transition"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                                  {reply.content}
                                </p>
                                {reply.attachment_url && (
                                  <img
                                    src={reply.attachment_url}
                                    alt={reply.attachment_name || 'Reply attachment'}
                                    className="max-h-36 rounded-lg border border-slate-200 dark:border-white/10 object-cover mt-1"
                                  />
                                )}
                                {reply.link_url && (
                                  <a
                                    href={reply.link_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[10px] text-[#176BFF] dark:text-[#00E5FF] hover:underline"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span className="truncate max-w-[200px]">{reply.link_url}</span>
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Compact Inline Reply Form with + Attachment Control */}
                        <form onSubmit={(e) => handleSendReply(e, post)} className="space-y-2">
                          {(replyImageFile || showReplyLinkInput) && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              {replyImageFile && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EAF3FF] dark:bg-[#00A8FF]/20 text-[#176BFF] dark:text-[#00E5FF] font-semibold">
                                  <ImageIcon className="w-3 h-3" />
                                  <span className="truncate max-w-[140px]">{replyImageFile.name}</span>
                                  <button type="button" onClick={() => setReplyImageFile(null)}>
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              )}
                              {showReplyLinkInput && (
                                <div className="flex items-center gap-1.5 flex-1 min-w-[180px]">
                                  <input
                                    type="url"
                                    value={replyLink}
                                    onChange={(e) => setReplyLink(e.target.value)}
                                    placeholder="https://..."
                                    className="flex-1 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-[11px]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowReplyLinkInput(false);
                                      setReplyLink('');
                                    }}
                                    className="text-slate-400 hover:text-slate-700"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          <div className="relative flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setShowReplyAttachMenu(!showReplyAttachMenu)}
                              className="p-2 rounded-xl bg-slate-100 dark:bg-[#15233A] hover:bg-slate-200 dark:hover:bg-[#1F2E47] text-[#176BFF] dark:text-[#00E5FF] transition shrink-0"
                              title="Add image or link"
                            >
                              <Plus className="w-4 h-4" />
                            </button>

                            {showReplyAttachMenu && (
                              <div className="absolute bottom-11 left-0 z-20 bg-white dark:bg-[#0D1833] border border-slate-200 dark:border-white/10 rounded-xl shadow-lg p-1.5 flex flex-col gap-1 min-w-[140px]">
                                <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold cursor-pointer">
                                  <ImageIcon className="w-3.5 h-3.5 text-[#176BFF]" />
                                  <span>Image</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f && f.type.startsWith('image/') && f.size <= 10 * 1024 * 1024) {
                                        setReplyImageFile(f);
                                      }
                                      setShowReplyAttachMenu(false);
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowReplyLinkInput(true);
                                    setShowReplyAttachMenu(false);
                                  }}
                                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold text-left"
                                >
                                  <LinkIcon className="w-3.5 h-3.5 text-[#176BFF]" />
                                  <span>Link</span>
                                </button>
                              </div>
                            )}

                            <input
                              type="text"
                              value={replyInput}
                              onChange={(e) => setReplyInput(e.target.value)}
                              disabled={isSendingReply}
                              placeholder="Write a reply..."
                              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:border-[#176BFF] disabled:opacity-60"
                            />
                            <button
                              type="submit"
                              disabled={isSendingReply || !replyInput.trim()}
                              className="p-2 rounded-xl bg-[#176BFF] hover:bg-[#1358d4] text-white transition shadow-sm disabled:opacity-50 shrink-0"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {hasMoreDiscussions && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => void handleLoadMoreDiscussions()}
                  disabled={isLoadingMore}
                  className="px-5 py-2.5 rounded-xl bg-white dark:bg-[#0B1530] border border-slate-200 dark:border-white/15 text-xs font-bold text-[#176BFF] dark:text-[#00E5FF] hover:border-[#176BFF] transition shadow-xs disabled:opacity-50"
                >
                  {isLoadingMore ? 'Loading more...' : 'Load More Discussions'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= CHANNEL B: REQUEST A MENTOR ================= */}
      {activeTab === 'mentor' && (
        <div className="space-y-6">
          {/* Top Info & New Request Trigger */}
          <div className="bg-gradient-to-r from-[#EAF3FF] via-white to-[#F5F9FF] dark:from-[#0B1530] dark:via-[#0D1833] dark:to-[#050816] p-6 rounded-3xl border border-slate-200 dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm transition-colors">
            <div className="space-y-1">
              <span className="text-xs font-bold text-[#176BFF] dark:text-[#00E5FF] uppercase tracking-wider font-mono flex items-center gap-1.5">
                <HelpCircle className="w-4 h-4 text-[#00A3FF]" />
                Confidential Faculty Advisory
              </span>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                Private 1-on-1 Mentor Support
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#9BAAC2] max-w-xl">
                Submit specific technical doubts, architecture questions, or code debugging requests directly to your assigned course mentors.
              </p>
            </div>

            <button
              onClick={() => setShowMentorModal(true)}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#176BFF] to-[#00A3FF] text-white text-xs font-bold shadow-lg shadow-[#00A3FF]/25 flex items-center gap-2 shrink-0 hover:scale-105 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Submit Doubt to Mentor</span>
            </button>
          </div>

          {/* Mentor Requests List */}
          {mentorRequests.length === 0 ? (
            <div className="bg-white dark:bg-[#0B1530] p-12 text-center rounded-3xl border border-slate-200 dark:border-white/10 shadow-xs space-y-3">
              <UserCheck className="w-12 h-12 text-[#00A3FF] mx-auto opacity-40" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Mentor Requests Yet</h3>
              <p className="text-xs text-slate-500 dark:text-[#9BAAC2] max-w-sm mx-auto">
                Whenever you encounter architectural challenges or debugging blockers in your courses, submit a request here for direct faculty guidance.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {mentorRequests.map(req => {
                const statusColors = {
                  pending: 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/40',
                  assigned: 'bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800/40',
                  in_progress: 'bg-[#EAF3FF] dark:bg-[#00A8FF]/20 text-[#176BFF] dark:text-[#00E5FF] border-[#00A3FF]/30',
                  resolved: 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40'
                };

                return (
                  <div
                    key={req.id}
                    onClick={() => setSelectedRequest(req)}
                    className="p-5 rounded-3xl bg-white dark:bg-[#0B1530] border border-slate-200 dark:border-white/10 hover:border-[#176BFF] dark:hover:border-[#00A3FF] transition shadow-xs cursor-pointer space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-[#15233A] text-slate-700 dark:text-[#9BAAC2] border border-slate-200 dark:border-white/10">
                        {req.course_title}
                      </span>
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${statusColors[req.status]}`}>
                        {req.status.replace('_', ' ')}
                      </span>
                    </div>

                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {req.doubt_title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {req.doubt_description}
                    </p>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/10 text-xs">
                      <span className="text-[11px] text-slate-500 dark:text-[#9BAAC2]">
                        Assigned Mentor: <strong className="text-slate-900 dark:text-white">{req.assigned_mentor_name}</strong>
                      </span>
                      <span className="text-[11px] font-semibold text-[#176BFF] dark:text-[#00E5FF]">
                        {req.replies.length} Responses
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* New General Discussion Modal */}
      {showNewPostModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#0D1833] rounded-3xl border border-slate-200 dark:border-white/10 p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[calc(100dvh-2rem)] my-auto overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Start a Community Discussion</h3>
            <form onSubmit={handleCreatePost} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#9BAAC2]">Discussion Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Next.js 15 Server Actions best practices"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#9BAAC2]">Discussion Content *</label>
                <textarea
                  rows={4}
                  required
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Share details, architecture questions, or insights..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 mt-1"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#9BAAC2] block mb-1">
                    Image Attachment (Optional)
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs cursor-pointer hover:border-[#176BFF] transition">
                    <ImageIcon className="w-4 h-4 text-[#176BFF] shrink-0" />
                    <span className="truncate text-slate-600 dark:text-slate-300">
                      {newPostImageFile ? newPostImageFile.name : 'Attach image...'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f && f.type.startsWith('image/') && f.size <= 10 * 1024 * 1024) {
                          setNewPostImageFile(f);
                        }
                      }}
                    />
                  </label>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#9BAAC2] block mb-1">
                    Reference Link (Optional)
                  </label>
                  <input
                    type="url"
                    value={newPostLink}
                    onChange={(e) => setNewPostLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder-slate-400"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewPostModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-[#9BAAC2] hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#176BFF] hover:bg-[#1358d4] text-white text-xs font-bold shadow-md shadow-[#00A3FF]/20"
                >
                  Publish Discussion
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Mentor Request Modal */}
      {showMentorModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#0D1833] rounded-3xl border border-slate-200 dark:border-white/10 p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[calc(100dvh-2rem)] my-auto overflow-y-auto">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EAF3FF] dark:bg-[#00A8FF]/20 text-[#176BFF] dark:text-[#00E5FF] font-mono">
                Private Advisory
              </span>
              <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">Submit Doubt to Assigned Mentor</h3>
            </div>

            <form onSubmit={handleCreateMentorRequest} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#9BAAC2]">Select Enrolled Course</label>
                <select
                  required
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white mt-1"
                >
                  <option value="" className="bg-white dark:bg-[#0D1833] text-slate-900 dark:text-white">-- Choose Course --</option>
                  {courses.map(c => (
                    <option key={c.id} value={c.id} className="bg-white dark:bg-[#0D1833] text-slate-900 dark:text-white">{c.title}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#9BAAC2]">Doubt Subject</label>
                <input
                  type="text"
                  required
                  value={doubtTitle}
                  onChange={(e) => setDoubtTitle(e.target.value)}
                  placeholder="e.g. Memory leak in WebSocket connection listener"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#9BAAC2]">Detailed Description</label>
                <textarea
                  rows={3}
                  required
                  value={doubtDescription}
                  onChange={(e) => setDoubtDescription(e.target.value)}
                  placeholder="Explain what you tried, the expected behavior, and where you are blocked..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-[#9BAAC2]">Optional Code Snippet</label>
                <textarea
                  rows={2}
                  value={codeSnippet}
                  onChange={(e) => setCodeSnippet(e.target.value)}
                  placeholder="Paste relevant snippet..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 mt-1"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMentorModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-[#9BAAC2] hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#00A3FF] hover:bg-[#008fdb] text-white text-xs font-bold shadow-md shadow-[#00A3FF]/20"
                >
                  Submit to Mentor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Selected Mentor Request Details Modal */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#0D1833] rounded-3xl border border-slate-200 dark:border-white/10 p-6 max-w-xl w-full shadow-2xl space-y-4 max-h-[calc(100dvh-2rem)] my-auto overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EAF3FF] dark:bg-[#00A8FF]/20 text-[#176BFF] dark:text-[#00E5FF] font-mono">
                  {selectedRequest.course_title}
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">{selectedRequest.doubt_title}</h3>
              </div>
              <button
                onClick={() => setSelectedRequest(null)}
                className="text-slate-500 dark:text-[#9BAAC2] hover:text-slate-900 dark:hover:text-white text-xs font-bold"
              >
                Close
              </button>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-[#101A2D] p-4 rounded-2xl border border-slate-200 dark:border-white/10">
              {selectedRequest.doubt_description}
            </p>

            {selectedRequest.code_snippet && (
              <pre className="p-3.5 rounded-2xl bg-[#0A101D] text-emerald-400 text-[11px] font-mono overflow-x-auto border border-white/10">
                <code>{selectedRequest.code_snippet}</code>
              </pre>
            )}

            {/* Replies Thread */}
            <div className="space-y-2.5 pt-2">
              <h5 className="text-xs font-bold text-slate-900 dark:text-white">Mentor Responses</h5>
              {selectedRequest.replies.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-[#9BAAC2] italic py-2">
                  Awaiting mentor response. You will receive a notification when updated.
                </div>
              ) : (
                selectedRequest.replies.map(r => (
                  <div key={r.id} className="p-3.5 rounded-2xl bg-[#EAF3FF]/70 dark:bg-[#15233A] border border-[#00A3FF]/20 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#176BFF] dark:text-[#00D1FF]">{r.author_name}</span>
                      <span className="text-[10px] text-slate-500 dark:text-[#9BAAC2]">{new Date(r.created_at).toLocaleDateString()}</span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{r.content}</p>
                  </div>
                ))
              )}
            </div>

            {/* Add Follow-up Message */}
            <form onSubmit={handleSendMentorReply} className="flex gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <input
                type="text"
                value={mentorReplyInput}
                onChange={(e) => setMentorReplyInput(e.target.value)}
                placeholder="Follow up with mentor..."
                className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-hidden focus:border-[#176BFF]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#176BFF] text-white text-xs font-bold shadow-sm"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
