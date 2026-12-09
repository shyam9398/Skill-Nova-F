"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onMentorRequestReplyNotify = exports.onMentorRequestCreatedNotify = exports.onDiscussionReplyNotify = exports.onAnnouncementCreatedNotify = exports.onSaturdaySpecialReleasedNotify = exports.onQuizActiveNotify = exports.onInterviewQuestionReleasedNotify = exports.onFlashcardReleasedNotify = exports.onPresentationReleasedNotify = exports.onLearningResourceReleasedNotify = exports.onTopicReleasedNotify = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const firebaseAdmin_1 = require("./firebaseAdmin");
function sanitizeDocId(raw) {
    return raw.replace(/[^a-zA-Z0-9:_-]/g, "_").slice(0, 240);
}
async function createDeduplicatedNotifications(items) {
    if (items.length === 0)
        return;
    const nowIso = new Date().toISOString();
    for (let i = 0; i < items.length; i += 400) {
        const batch = firebaseAdmin_1.db.batch();
        const slice = items.slice(i, i + 400);
        for (const n of slice) {
            const docId = sanitizeDocId(n.dedupe_key);
            const ref = firebaseAdmin_1.db.collection("notifications").doc(docId);
            batch.set(ref, {
                id: docId,
                user_id: n.user_id,
                title: n.title,
                message: n.message,
                type: n.type,
                link: n.link || null,
                read: false,
                is_read: false,
                clicked_at: null,
                expires_at: null,
                dedupe_key: n.dedupe_key,
                post_id: n.post_id || null,
                actor_id: n.actor_id || null,
                created_at: nowIso,
            }, { merge: false });
        }
        await batch.commit().catch(() => undefined);
    }
}
async function getEnrolledStudentIds(courseId) {
    if (courseId) {
        const enrSnap = await firebaseAdmin_1.db
            .collection("course_enrollments")
            .where("course_id", "==", courseId)
            .get();
        return [...new Set(enrSnap.docs.map((d) => String(d.data().student_id || "")).filter(Boolean))];
    }
    const stuSnap = await firebaseAdmin_1.db.collection("students").where("status", "==", "active").get();
    return stuSnap.docs.map((d) => d.id);
}
function isNewlyReleased(before, after) {
    if (!after)
        return false;
    const stAfter = String(after.release_status || "").toLowerCase();
    const pubAfter = after.is_published !== false;
    const nowReleased = (stAfter === "released" || stAfter === "published" || stAfter === "active" || (!stAfter && pubAfter)) &&
        pubAfter;
    if (!nowReleased)
        return false;
    if (!before)
        return true;
    const stBefore = String(before.release_status || "").toLowerCase();
    const pubBefore = before.is_published !== false;
    const wasReleased = (stBefore === "released" || stBefore === "published" || stBefore === "active" || (!stBefore && pubBefore)) &&
        pubBefore;
    return !wasReleased;
}
async function notifyCourseRelease(prefix, entityId, courseId, title, message, type, link) {
    const studentIds = await getEnrolledStudentIds(courseId);
    if (studentIds.length === 0)
        return;
    await createDeduplicatedNotifications(studentIds.map((uid) => ({
        user_id: uid,
        title,
        message,
        type,
        link,
        dedupe_key: `${prefix}:${entityId}:${uid}`,
    })));
}
exports.onTopicReleasedNotify = (0, firestore_1.onDocumentWritten)("topics/{topicId}", async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!isNewlyReleased(before, after))
        return;
    if (String(after?.title || "").trim() === "__module_resources_container__")
        return;
    const courseId = typeof after?.course_id === "string" ? after.course_id : null;
    await notifyCourseRelease("topic_release", event.params.topicId, courseId, `New Topic Released: ${String(after?.title || "Curriculum Topic")}`, "New course material is now available in your curriculum.", "resource", courseId ? `/student/courses/${courseId}` : "/student/resources");
});
exports.onLearningResourceReleasedNotify = (0, firestore_1.onDocumentWritten)("learning_resources/{resourceId}", async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!isNewlyReleased(before, after))
        return;
    const courseId = typeof after?.course_id === "string" ? after.course_id : null;
    await notifyCourseRelease("lr_release", event.params.resourceId, courseId, `New Resource: ${String(after?.title || "Study Material")}`, "New notes or study resources have been published.", "resource", courseId ? `/student/courses/${courseId}` : "/student/resources");
});
exports.onPresentationReleasedNotify = (0, firestore_1.onDocumentWritten)("presentations/{presId}", async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!isNewlyReleased(before, after))
        return;
    const courseId = typeof after?.course_id === "string" ? after.course_id : null;
    await notifyCourseRelease("pres_release", event.params.presId, courseId, `New Slides: ${String(after?.title || "Presentation")}`, "A new presentation deck has been released for your course.", "resource", courseId ? `/student/courses/${courseId}` : "/student/resources");
});
exports.onFlashcardReleasedNotify = (0, firestore_1.onDocumentWritten)("flashcards/{cardId}", async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!isNewlyReleased(before, after))
        return;
    const courseId = typeof after?.course_id === "string" ? after.course_id : null;
    await notifyCourseRelease("fc_release", event.params.cardId, courseId, `New Flashcard Deck: ${String(after?.title || "Practice Flashcards")}`, "New flashcards are ready for active recall practice.", "resource", "/student/flashcards");
});
exports.onInterviewQuestionReleasedNotify = (0, firestore_1.onDocumentWritten)("interview_questions/{iqId}", async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!isNewlyReleased(before, after))
        return;
    const courseId = typeof after?.course_id === "string" ? after.course_id : null;
    await notifyCourseRelease("iq_release", event.params.iqId, courseId, `New Interview Prep: ${String(after?.title || "Interview Question")}`, "New technical interview preparation material has been published.", "resource", "/student/interview-prep");
});
exports.onQuizActiveNotify = (0, firestore_1.onDocumentWritten)("quizzes/{quizId}", async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after)
        return;
    const nowActive = after.status === "active";
    const wasActive = before?.status === "active";
    if (!nowActive || wasActive)
        return;
    const courseId = typeof after.course_id === "string" ? after.course_id : null;
    await notifyCourseRelease("quiz_active", event.params.quizId, courseId, `Quiz Live: ${String(after.title || "Assessment")}`, "A scheduled quiz assessment is now open for submissions.", "quiz", "/student/practice");
});
exports.onSaturdaySpecialReleasedNotify = (0, firestore_1.onDocumentWritten)("saturday_special/{sessionId}", async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!isNewlyReleased(before, after))
        return;
    await notifyCourseRelease("sat_release", event.params.sessionId, null, `Saturday Special: ${String(after?.title || "New Session")}`, "A new Saturday Special session is now available.", "saturday_special", "/student/saturday-special");
});
exports.onAnnouncementCreatedNotify = (0, firestore_1.onDocumentCreated)("announcements/{annId}", async (event) => {
    const data = event.data?.data();
    if (!data)
        return;
    const targetRole = String(data.target_role || "all");
    const roleSnap = targetRole === "all"
        ? await firebaseAdmin_1.db.collection("user_roles").get()
        : await firebaseAdmin_1.db.collection("user_roles").where("role", "==", targetRole).get();
    const uids = roleSnap.docs.map((d) => d.id);
    await createDeduplicatedNotifications(uids.map((uid) => ({
        user_id: uid,
        title: String(data.title || "Announcement"),
        message: String(data.message || data.content || ""),
        type: "announcement",
        link: "/student/dashboard",
        dedupe_key: `ann:${event.params.annId}:${uid}`,
    })));
});
exports.onDiscussionReplyNotify = (0, firestore_1.onDocumentCreated)("discussion_replies/{replyId}", async (event) => {
    const reply = event.data?.data();
    if (!reply?.post_id)
        return;
    const postSnap = await firebaseAdmin_1.db.collection("discussion_posts").doc(String(reply.post_id)).get();
    const post = postSnap.data();
    if (!post?.author_id || post.author_id === reply.author_id)
        return;
    await createDeduplicatedNotifications([
        {
            user_id: String(post.author_id),
            title: "New Reply on Your Discussion",
            message: `${String(reply.author_name || "A member")} replied to "${String(post.title || "your post")}".`,
            type: "discussion",
            link: `/student/discussion?post=${reply.post_id}`,
            post_id: String(reply.post_id),
            actor_id: reply.author_id ? String(reply.author_id) : null,
            dedupe_key: `disc_reply:${event.params.replyId}:${post.author_id}`,
        },
    ]);
});
exports.onMentorRequestCreatedNotify = (0, firestore_1.onDocumentCreated)("mentor_requests/{requestId}", async (event) => {
    const req = event.data?.data();
    if (!req)
        return;
    const staffSnap = await firebaseAdmin_1.db
        .collection("user_roles")
        .where("role", "in", ["admin", "sub_admin"])
        .get();
    const staffIds = staffSnap.docs.map((d) => d.id);
    await createDeduplicatedNotifications(staffIds.map((uid) => ({
        user_id: uid,
        title: `New Mentor Request: ${String(req.doubt_title || "Student Doubt")}`,
        message: `${String(req.student_name || "A student")} submitted a doubt.`,
        type: "mentor",
        link: `/admin/discussions?tab=mentor_requests&request=${event.params.requestId}`,
        actor_id: req.student_id ? String(req.student_id) : null,
        dedupe_key: `mentor_req:${event.params.requestId}:${uid}`,
    })));
});
exports.onMentorRequestReplyNotify = (0, firestore_1.onDocumentCreated)("mentor_request_replies/{replyId}", async (event) => {
    const reply = event.data?.data();
    if (!reply?.request_id)
        return;
    const reqSnap = await firebaseAdmin_1.db.collection("mentor_requests").doc(String(reply.request_id)).get();
    const req = reqSnap.data();
    if (!req?.student_id)
        return;
    if (reply.author_role !== "student" && req.student_id !== reply.author_id) {
        await createDeduplicatedNotifications([
            {
                user_id: String(req.student_id),
                title: "Mentor Replied to Your Doubt",
                message: `${String(reply.author_name || "A mentor")} responded to "${String(req.doubt_title || "your request")}".`,
                type: "mentor",
                link: `/student/discussion?tab=mentor&request=${reply.request_id}`,
                actor_id: reply.author_id ? String(reply.author_id) : null,
                dedupe_key: `mentor_reply:${event.params.replyId}:${req.student_id}`,
            },
        ]);
    }
});
//# sourceMappingURL=notifications.js.map