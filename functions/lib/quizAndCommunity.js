"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.onDiscussionReplyDeleted = exports.onDiscussionReplyCreated = exports.toggleDiscussionLike = exports.getQuizLeaderboard = exports.submitQuizAttempt = void 0;
const crypto = __importStar(require("node:crypto"));
const https_1 = require("firebase-functions/v2/https");
const firestore_1 = require("firebase-functions/v2/firestore");
const admin = __importStar(require("firebase-admin"));
const firebaseAdmin_1 = require("./firebaseAdmin");
/**
 * Replaces PostgreSQL RPC `submit_quiz_attempt`.
 * Evaluates answers server-side against `quiz_answer_keys` so students never see correct answers.
 */
exports.submitQuizAttempt = (0, https_1.onCall)(async (request) => {
    const { uid } = await (0, firebaseAdmin_1.requireAuthenticated)(request);
    const body = (request.data || {});
    const quizId = String(body.p_quiz_id ?? body.quiz_id ?? "").trim();
    const answers = (body.p_answers ?? body.answers ?? {});
    const timeSpentSeconds = Number(body.p_time_spent_seconds ?? body.time_spent_seconds ?? 0) || 0;
    const isPractice = Boolean(body.p_is_practice ?? body.is_practice ?? false);
    if (!quizId) {
        throw new https_1.HttpsError("invalid-argument", "quiz_id is required.");
    }
    const [quizSnap, profileSnap, questionsSnap] = await Promise.all([
        firebaseAdmin_1.db.collection("quizzes").doc(quizId).get(),
        firebaseAdmin_1.db.collection("profiles").doc(uid).get(),
        firebaseAdmin_1.db.collection("quiz_questions").where("quiz_id", "==", quizId).orderBy("order_index", "asc").get(),
    ]);
    if (!quizSnap.exists) {
        throw new https_1.HttpsError("not-found", "Quiz not found.");
    }
    const quizData = quizSnap.data();
    const studentName = String(profileSnap.data()?.full_name ?? "Student");
    const questionDocs = questionsSnap.docs;
    const answerKeySnaps = await Promise.all(questionDocs.map((q) => firebaseAdmin_1.db.collection("quiz_answer_keys").doc(q.id).get()));
    const keyMap = new Map(answerKeySnaps.map((s) => [s.id, s.data() || {}]));
    let totalMarks = 0;
    let score = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    const breakdown = [];
    for (const qDoc of questionDocs) {
        const q = qDoc.data();
        const ak = keyMap.get(qDoc.id) || {};
        const marks = Number(q.marks) || 1;
        totalMarks += marks;
        const correctAnswer = String(ak.correct_answer ?? q.correct_answer ?? "").trim();
        const explanation = String(ak.explanation ?? q.explanation ?? "");
        const submitted = typeof answers[qDoc.id] === "string" ? answers[qDoc.id].trim() : "";
        let isCorrect = false;
        if (!submitted) {
            unansweredCount += 1;
        }
        else if (submitted.toLowerCase() === correctAnswer.toLowerCase()) {
            isCorrect = true;
            correctCount += 1;
            score += marks;
        }
        else {
            incorrectCount += 1;
        }
        breakdown.push({
            question_id: qDoc.id,
            submitted,
            correct_answer: correctAnswer,
            is_correct: isCorrect,
            explanation,
            marks,
        });
    }
    const totalQuestions = questionDocs.length;
    const accuracy = totalMarks > 0 ? Math.round((score / totalMarks) * 10000) / 100 : 0;
    const attemptId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const isFirstAttempt = await firebaseAdmin_1.db.runTransaction(async (tx) => {
        const existingFirst = await tx.get(firebaseAdmin_1.db
            .collection("quiz_attempts")
            .where("quiz_id", "==", quizId)
            .where("student_id", "==", uid)
            .where("is_first_attempt", "==", true)
            .limit(1));
        const first = !isPractice && existingFirst.empty;
        tx.set(firebaseAdmin_1.db.collection("quiz_attempts").doc(attemptId), {
            id: attemptId,
            quiz_id: quizId,
            course_id: quizData.course_id || null,
            student_id: uid,
            student_name: studentName,
            score,
            total_marks: totalMarks || Number(quizData.total_marks) || 100,
            total_questions: totalQuestions,
            correct_count: correctCount,
            incorrect_count: incorrectCount,
            unanswered_count: unansweredCount,
            accuracy,
            answers,
            is_first_attempt: first,
            is_practice: isPractice,
            status: "completed",
            time_spent_seconds: timeSpentSeconds,
            completed_at: nowIso,
        });
        return first;
    });
    // Compute live rank & participant count across first attempts
    const allFirstSnap = await firebaseAdmin_1.db
        .collection("quiz_attempts")
        .where("quiz_id", "==", quizId)
        .where("is_first_attempt", "==", true)
        .orderBy("score", "desc")
        .orderBy("accuracy", "desc")
        .orderBy("time_spent_seconds", "asc")
        .get();
    const totalParticipants = allFirstSnap.size || 1;
    const rankIdx = allFirstSnap.docs.findIndex((d) => d.data().student_id === uid);
    const rank = rankIdx >= 0 ? rankIdx + 1 : 1;
    return {
        attempt_id: attemptId,
        quiz_id: quizId,
        student_id: uid,
        student_name: studentName,
        score,
        total_marks: totalMarks || Number(quizData.total_marks) || 100,
        total_questions: totalQuestions,
        correct_count: correctCount,
        incorrect_count: incorrectCount,
        unanswered_count: unansweredCount,
        accuracy,
        is_first_attempt: isFirstAttempt,
        is_practice: isPractice,
        time_spent_seconds: timeSpentSeconds,
        completed_at: nowIso,
        rank,
        total_participants: totalParticipants,
        breakdown,
    };
});
/**
 * Replaces PostgreSQL RPC `get_quiz_leaderboard`.
 */
exports.getQuizLeaderboard = (0, https_1.onCall)(async (request) => {
    await (0, firebaseAdmin_1.requireAuthenticated)(request);
    const body = (request.data || {});
    const quizId = String(body.p_quiz_id ?? body.quiz_id ?? "").trim();
    if (!quizId) {
        throw new https_1.HttpsError("invalid-argument", "quiz_id is required.");
    }
    const snap = await firebaseAdmin_1.db
        .collection("quiz_attempts")
        .where("quiz_id", "==", quizId)
        .where("is_first_attempt", "==", true)
        .orderBy("score", "desc")
        .orderBy("accuracy", "desc")
        .orderBy("time_spent_seconds", "asc")
        .limit(100)
        .get();
    const profileSnaps = await Promise.all(snap.docs.map((d) => {
        const sid = String(d.data().student_id || "");
        return sid ? firebaseAdmin_1.db.collection("profiles").doc(sid).get() : Promise.resolve(null);
    }));
    const profileById = new Map();
    for (const ps of profileSnaps) {
        if (ps && ps.exists) {
            profileById.set(ps.id, ps.data() || {});
        }
    }
    let currentRank = 1;
    return snap.docs.map((d, idx) => {
        const data = d.data();
        if (idx > 0) {
            const prev = snap.docs[idx - 1].data();
            const isTie = (Number(data.score) || 0) === (Number(prev.score) || 0) &&
                (Number(data.accuracy) || 0) === (Number(prev.accuracy) || 0) &&
                (Number(data.time_spent_seconds) || 0) === (Number(prev.time_spent_seconds) || 0);
            if (!isTie) {
                currentRank = idx + 1;
            }
        }
        const profile = profileById.get(String(data.student_id || ""));
        return {
            rank: currentRank,
            student_id: data.student_id,
            student_name: String(profile?.full_name || data.student_name || "Student"),
            student_avatar: typeof profile?.avatar_url === "string" ? profile.avatar_url : undefined,
            score: Number(data.score) || 0,
            total_marks: Number(data.total_marks) || 100,
            accuracy: Number(data.accuracy) || 0,
            time_spent_seconds: Number(data.time_spent_seconds) || 0,
            completed_at: data.completed_at,
            is_first_attempt: true,
        };
    });
});
/**
 * Replaces PostgreSQL RPC `toggle_discussion_like`.
 */
exports.toggleDiscussionLike = (0, https_1.onCall)(async (request) => {
    const { uid } = await (0, firebaseAdmin_1.requireAuthenticated)(request);
    const body = (request.data || {});
    const postId = String(body.p_post_id ?? body.post_id ?? "").trim();
    if (!postId) {
        throw new https_1.HttpsError("invalid-argument", "post_id is required.");
    }
    return firebaseAdmin_1.db.runTransaction(async (tx) => {
        const postRef = firebaseAdmin_1.db.collection("discussion_posts").doc(postId);
        const likeRef = firebaseAdmin_1.db.collection("discussion_likes").doc(`${postId}_${uid}`);
        const [postSnap, likeSnap] = await Promise.all([tx.get(postRef), tx.get(likeRef)]);
        if (!postSnap.exists) {
            throw new https_1.HttpsError("not-found", "Discussion post not found.");
        }
        const postData = postSnap.data();
        const currentLikedBy = Array.isArray(postData.liked_by) ? [...postData.liked_by] : [];
        let liked = false;
        if (likeSnap.exists) {
            tx.delete(likeRef);
            const filtered = currentLikedBy.filter((id) => id !== uid);
            tx.update(postRef, {
                liked_by: filtered,
                likes_count: Math.max(0, filtered.length),
            });
            liked = false;
        }
        else {
            tx.set(likeRef, {
                id: `${postId}_${uid}`,
                post_id: postId,
                user_id: uid,
                created_at: new Date().toISOString(),
            });
            const updated = currentLikedBy.includes(uid) ? currentLikedBy : [...currentLikedBy, uid];
            tx.update(postRef, {
                liked_by: updated,
                likes_count: updated.length,
            });
            liked = true;
        }
        return { liked };
    });
});
/**
 * Replaces trigger `trg_discussion_reply_count_sync` (`sync_discussion_reply_count`).
 */
exports.onDiscussionReplyCreated = (0, firestore_1.onDocumentCreated)("discussion_replies/{replyId}", async (event) => {
    const postId = event.data?.data()?.post_id;
    if (!postId)
        return;
    await firebaseAdmin_1.db
        .collection("discussion_posts")
        .doc(postId)
        .update({ replies_count: admin.firestore.FieldValue.increment(1) })
        .catch(() => undefined);
});
exports.onDiscussionReplyDeleted = (0, firestore_1.onDocumentDeleted)("discussion_replies/{replyId}", async (event) => {
    const postId = event.data?.data()?.post_id;
    if (!postId)
        return;
    await firebaseAdmin_1.db
        .collection("discussion_posts")
        .doc(postId)
        .update({ replies_count: admin.firestore.FieldValue.increment(-1) })
        .catch(() => undefined);
});
//# sourceMappingURL=quizAndCommunity.js.map