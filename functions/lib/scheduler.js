"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processScheduledReleases = void 0;
const scheduler_1 = require("firebase-functions/v2/scheduler");
const firebaseAdmin_1 = require("./firebaseAdmin");
async function commitInChunks(ops) {
    for (let i = 0; i < ops.length; i += 400) {
        const batch = firebaseAdmin_1.db.batch();
        const slice = ops.slice(i, i + 400);
        for (const op of slice) {
            if (op.type === "update" && op.data) {
                batch.update(op.ref, op.data);
            }
            else if (op.type === "delete") {
                batch.delete(op.ref);
            }
        }
        await batch.commit();
    }
}
/**
 * Replaces pg_cron job `skillnova_scheduled_releases` (`process_scheduled_releases()`)
 * and `cleanup_expired_notifications()`.
 * Runs every minute and commits in chunks of <= 400 operations to handle >500 docs safely.
 */
exports.processScheduledReleases = (0, scheduler_1.onSchedule)("every 1 minutes", async () => {
    const nowIso = new Date().toISOString();
    const ops = [];
    // 1. Quizzes: upcoming -> active, upcoming/active -> closed
    const upcomingQuizzes = await firebaseAdmin_1.db
        .collection("quizzes")
        .where("status", "==", "upcoming")
        .where("start_time", "<=", nowIso)
        .get();
    for (const doc of upcomingQuizzes.docs) {
        const endTime = String(doc.data().end_time ?? "");
        if (endTime >= nowIso) {
            ops.push({ type: "update", ref: doc.ref, data: { status: "active", updated_at: nowIso } });
        }
        else {
            ops.push({ type: "update", ref: doc.ref, data: { status: "closed", updated_at: nowIso } });
        }
    }
    const activeQuizzes = await firebaseAdmin_1.db
        .collection("quizzes")
        .where("status", "==", "active")
        .where("end_time", "<", nowIso)
        .get();
    for (const doc of activeQuizzes.docs) {
        ops.push({ type: "update", ref: doc.ref, data: { status: "closed", updated_at: nowIso } });
    }
    // 2. Scheduled release collections
    const scheduledCollections = [
        { name: "learning_resources", extra: { is_published: true } },
        { name: "presentations", extra: { is_published: true } },
        { name: "topics", extra: { is_published: true } },
        { name: "flashcards", extra: { is_published: true } },
        { name: "interview_questions", extra: { is_published: true } },
        { name: "saturday_special", extra: { is_published: true } },
        { name: "saturday_special_resources", extra: { is_published: true } },
    ];
    for (const col of scheduledCollections) {
        const snap = await firebaseAdmin_1.db
            .collection(col.name)
            .where("release_status", "==", "scheduled")
            .where("scheduled_release_at", "<=", nowIso)
            .get();
        for (const doc of snap.docs) {
            const data = doc.data();
            ops.push({
                type: "update",
                ref: doc.ref,
                data: {
                    release_status: "released",
                    ...col.extra,
                    published_at: data.published_at || nowIso,
                    released_at: data.released_at || nowIso,
                    updated_at: nowIso,
                },
            });
        }
    }
    // 3. Cleanup expired notifications (clicked_at + 1 hour expires_at <= now)
    const expiredNotifs = await firebaseAdmin_1.db
        .collection("notifications")
        .where("expires_at", "<=", nowIso)
        .limit(500)
        .get();
    for (const doc of expiredNotifs.docs) {
        ops.push({ type: "delete", ref: doc.ref });
    }
    if (ops.length > 0) {
        await commitInChunks(ops);
    }
});
//# sourceMappingURL=scheduler.js.map