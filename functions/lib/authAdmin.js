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
exports.recordAuditEvent = exports.createSubAdmin = exports.deleteStudent = exports.updateStudent = exports.createStudent = exports.onCourseCreatedAssignSubAdmin = exports.syncSubAdminCourseClaims = exports.syncUserRoleClaims = void 0;
const crypto = __importStar(require("node:crypto"));
const https_1 = require("firebase-functions/v2/https");
const firestore_1 = require("firebase-functions/v2/firestore");
const admin = __importStar(require("firebase-admin"));
const firebaseAdmin_1 = require("./firebaseAdmin");
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,50}$/;
const SUBADMIN_USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;
/**
 * Keeps Firebase Auth Custom Claims (`role`, `assignedCourses`) in sync with Firestore.
 */
exports.syncUserRoleClaims = (0, firestore_1.onDocumentWritten)("user_roles/{userId}", async (event) => {
    const userId = event.params.userId;
    const afterData = event.data?.after.data();
    if (!afterData) {
        await firebaseAdmin_1.auth.setCustomUserClaims(userId, {}).catch(() => undefined);
        return;
    }
    const role = afterData.role;
    let assignedCourses = [];
    if (role === "sub_admin") {
        const subAdminSnap = await firebaseAdmin_1.db.collection("sub_admins").doc(userId).get();
        if (subAdminSnap.exists) {
            const raw = subAdminSnap.data()?.assigned_courses;
            if (Array.isArray(raw)) {
                assignedCourses = raw.filter((c) => typeof c === "string");
            }
        }
    }
    await firebaseAdmin_1.auth.setCustomUserClaims(userId, {
        role,
        ...(role === "sub_admin" ? { assignedCourses } : {}),
    });
});
exports.syncSubAdminCourseClaims = (0, firestore_1.onDocumentWritten)("sub_admins/{userId}", async (event) => {
    const userId = event.params.userId;
    const afterData = event.data?.after.data();
    const roleSnap = await firebaseAdmin_1.db.collection("user_roles").doc(userId).get();
    const role = roleSnap.data()?.role;
    if (role !== "sub_admin")
        return;
    const assignedCourses = Array.isArray(afterData?.assigned_courses)
        ? afterData.assigned_courses.filter((c) => typeof c === "string")
        : [];
    await firebaseAdmin_1.auth.setCustomUserClaims(userId, {
        role: "sub_admin",
        assignedCourses,
    });
});
/**
 * Replaces PostgreSQL trigger `handle_course_creation_assignment()`.
 * Automatically assigns a newly created course to the sub-admin who created it.
 */
exports.onCourseCreatedAssignSubAdmin = (0, firestore_1.onDocumentCreated)("courses/{courseId}", async (event) => {
    const courseId = event.params.courseId;
    const data = event.data?.data();
    const createdBy = typeof data?.created_by === "string" ? data.created_by.trim() : "";
    if (!createdBy)
        return;
    const roleSnap = await firebaseAdmin_1.db.collection("user_roles").doc(createdBy).get();
    if (roleSnap.data()?.role !== "sub_admin")
        return;
    await firebaseAdmin_1.db
        .collection("sub_admins")
        .doc(createdBy)
        .set({
        user_id: createdBy,
        assigned_courses: admin.firestore.FieldValue.arrayUnion(courseId),
    }, { merge: true });
});
/**
 * Replaces Supabase Edge Function `create-student` + `create_student_records` RPC.
 */
exports.createStudent = (0, https_1.onCall)(async (request) => {
    const callerId = await (0, firebaseAdmin_1.requireAdmin)(request);
    const body = (request.data || {});
    const requestId = crypto.randomUUID();
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    const fullName = String(body.full_name ?? "").trim();
    const phoneNumber = String(body.phone_number ?? "").trim();
    const college = typeof body.college === "string" && body.college.trim() ? body.college.trim() : null;
    const branch = typeof body.branch === "string" && body.branch.trim() ? body.branch.trim() : null;
    const yearOfStudy = typeof body.year_of_study === "string" && body.year_of_study.trim() ? body.year_of_study.trim() : null;
    const courseIds = Array.isArray(body.course_ids)
        ? [...new Set(body.course_ids.filter((id) => typeof id === "string" && id.trim() !== ""))]
        : [];
    if (!username || !password || !fullName) {
        throw new https_1.HttpsError("invalid-argument", "Username, password and full name are required.");
    }
    if (!USERNAME_REGEX.test(username)) {
        throw new https_1.HttpsError("invalid-argument", "Username must be 3-50 characters and contain only letters, numbers, dots, underscores or hyphens.");
    }
    if (password.length < 8) {
        throw new https_1.HttpsError("invalid-argument", "Password must contain at least 8 characters.");
    }
    const lowerUsername = username.toLowerCase();
    const email = `${lowerUsername}@student.skillnova.edu`;
    // Validate published courses before creating Auth user
    if (courseIds.length > 0) {
        const courseSnaps = await Promise.all(courseIds.map((id) => firebaseAdmin_1.db.collection("courses").doc(id).get()));
        const allPublished = courseSnaps.every((s) => s.exists && s.data()?.is_published === true);
        if (!allPublished) {
            throw new https_1.HttpsError("invalid-argument", "One or more selected courses do not exist or are not published.");
        }
    }
    // Preflight uniqueness check
    const existingUsernameDoc = await firebaseAdmin_1.db.collection("usernames").doc(lowerUsername).get();
    if (existingUsernameDoc.exists) {
        throw new https_1.HttpsError("already-exists", `Username "${username}" is already taken.`);
    }
    let createdUid = null;
    try {
        const userRecord = await firebaseAdmin_1.auth.createUser({
            email,
            password,
            displayName: fullName,
            emailVerified: true,
        });
        createdUid = userRecord.uid;
        await firebaseAdmin_1.auth.setCustomUserClaims(createdUid, { role: "student" });
        const nowIso = new Date().toISOString();
        await firebaseAdmin_1.db.runTransaction(async (tx) => {
            const unameRef = firebaseAdmin_1.db.collection("usernames").doc(lowerUsername);
            const unameSnap = await tx.get(unameRef);
            if (unameSnap.exists) {
                throw new https_1.HttpsError("already-exists", `Username "${username}" is already taken.`);
            }
            const profileRef = firebaseAdmin_1.db.collection("profiles").doc(createdUid);
            const roleRef = firebaseAdmin_1.db.collection("user_roles").doc(createdUid);
            const studentRef = firebaseAdmin_1.db.collection("students").doc(createdUid);
            tx.set(unameRef, {
                uid: createdUid,
                username,
                email,
                created_at: nowIso,
            });
            tx.set(profileRef, {
                id: createdUid,
                email,
                full_name: fullName,
                username,
                phone_number: phoneNumber || null,
                avatar_url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
                theme_preference: "light",
                created_at: nowIso,
                updated_at: nowIso,
            });
            tx.set(roleRef, {
                id: createdUid,
                user_id: createdUid,
                role: "student",
                assigned_by: callerId,
                created_at: nowIso,
            });
            tx.set(studentRef, {
                id: createdUid,
                user_id: createdUid,
                college,
                branch,
                year_of_study: yearOfStudy,
                batch_year: null,
                status: "active",
                created_at: nowIso,
            });
            for (const courseId of courseIds) {
                const enrRef = firebaseAdmin_1.db.collection("course_enrollments").doc(`${courseId}_${createdUid}`);
                tx.set(enrRef, {
                    id: `${courseId}_${createdUid}`,
                    course_id: courseId,
                    student_id: createdUid,
                    status: "enrolled",
                    enrolled_at: nowIso,
                });
            }
        });
        return {
            success: true,
            message: "Student account created successfully",
            user: {
                id: createdUid,
                username,
                email,
                full_name: fullName,
                phone_number: phoneNumber || null,
                college,
                branch,
                year_of_study: yearOfStudy,
            },
        };
    }
    catch (err) {
        if (createdUid) {
            await firebaseAdmin_1.auth.deleteUser(createdUid).catch((compErr) => {
                console.error("[createStudent] RECONCILIATION_REQUIRED", {
                    request_id: requestId,
                    caller_id: callerId,
                    user_id: createdUid,
                    error: String(compErr),
                });
            });
        }
        if (err instanceof https_1.HttpsError)
            throw err;
        const message = err instanceof Error ? err.message : "Failed to create student";
        if (message.toLowerCase().includes("already exists")) {
            throw new https_1.HttpsError("already-exists", `Username "${username}" is already registered.`);
        }
        throw new https_1.HttpsError("internal", message);
    }
});
/**
 * Replaces Supabase Edge Function `update-student`.
 */
exports.updateStudent = (0, https_1.onCall)(async (request) => {
    await (0, firebaseAdmin_1.requireAdmin)(request);
    const body = (request.data || {});
    const studentUserId = String(body.student_user_id ?? "").trim();
    const fullName = String(body.full_name ?? "").trim();
    const username = String(body.username ?? "").trim();
    const phoneNumber = typeof body.phone_number === "string" ? body.phone_number.trim() : "";
    const college = typeof body.college === "string" && body.college.trim() ? body.college.trim() : null;
    const branch = typeof body.branch === "string" && body.branch.trim() ? body.branch.trim() : null;
    const yearOfStudy = typeof body.year_of_study === "string" && body.year_of_study.trim() ? body.year_of_study.trim() : null;
    const newPassword = typeof body.new_password === "string" ? body.new_password : "";
    const confirmPassword = typeof body.confirm_password === "string" ? body.confirm_password : "";
    if (!studentUserId || !fullName || !username) {
        throw new https_1.HttpsError("invalid-argument", "student_user_id, full_name and username are required.");
    }
    if (!USERNAME_REGEX.test(username)) {
        throw new https_1.HttpsError("invalid-argument", "Invalid username format.");
    }
    if (newPassword || confirmPassword) {
        if (newPassword.length < 8) {
            throw new https_1.HttpsError("invalid-argument", "Password must contain at least 8 characters.");
        }
        if (newPassword !== confirmPassword) {
            throw new https_1.HttpsError("invalid-argument", "Passwords do not match.");
        }
    }
    const profileRef = firebaseAdmin_1.db.collection("profiles").doc(studentUserId);
    const profileSnap = await profileRef.get();
    if (!profileSnap.exists) {
        throw new https_1.HttpsError("not-found", "Student profile not found.");
    }
    const roleSnap = await firebaseAdmin_1.db.collection("user_roles").doc(studentUserId).get();
    if (roleSnap.data()?.role !== "student") {
        throw new https_1.HttpsError("failed-precondition", "Target user is not a student.");
    }
    const currentProfile = profileSnap.data();
    const oldLower = String(currentProfile.username ?? "").toLowerCase();
    const newLower = username.toLowerCase();
    const currentEmail = String(currentProfile.email ?? "");
    const usesSyntheticEmail = !currentEmail || currentEmail.toLowerCase().endsWith("@student.skillnova.edu");
    const nextEmail = usesSyntheticEmail ? `${newLower}@student.skillnova.edu` : currentEmail;
    if (oldLower !== newLower) {
        const dupSnap = await firebaseAdmin_1.db.collection("usernames").doc(newLower).get();
        if (dupSnap.exists && dupSnap.data()?.uid !== studentUserId) {
            throw new https_1.HttpsError("already-exists", `Username "${username}" is already taken by another student.`);
        }
    }
    await firebaseAdmin_1.auth.updateUser(studentUserId, {
        displayName: fullName,
        ...(nextEmail !== currentEmail ? { email: nextEmail, emailVerified: true } : {}),
        ...(newPassword ? { password: newPassword } : {}),
    });
    const nowIso = new Date().toISOString();
    await firebaseAdmin_1.db.runTransaction(async (tx) => {
        if (oldLower && oldLower !== newLower) {
            tx.delete(firebaseAdmin_1.db.collection("usernames").doc(oldLower));
        }
        tx.set(firebaseAdmin_1.db.collection("usernames").doc(newLower), {
            uid: studentUserId,
            username,
            email: nextEmail,
            updated_at: nowIso,
        });
        tx.update(profileRef, {
            full_name: fullName,
            username,
            email: nextEmail,
            phone_number: phoneNumber || null,
            updated_at: nowIso,
        });
        tx.set(firebaseAdmin_1.db.collection("students").doc(studentUserId), {
            user_id: studentUserId,
            college,
            branch,
            year_of_study: yearOfStudy,
        }, { merge: true });
    });
    return {
        success: true,
        message: "Student updated successfully",
        user: {
            id: studentUserId,
            username,
            email: nextEmail,
            full_name: fullName,
            phone_number: phoneNumber || null,
            college,
            branch,
            year_of_study: yearOfStudy,
        },
    };
});
/**
 * Replaces Supabase Edge Function `delete-student` with safe Auth-first deletion and audit lifecycle.
 */
exports.deleteStudent = (0, https_1.onCall)(async (request) => {
    const callerId = await (0, firebaseAdmin_1.requireAdmin)(request);
    const body = (request.data || {});
    const studentUserId = String(body.student_user_id ?? "").trim();
    const requestId = crypto.randomUUID();
    if (!studentUserId) {
        throw new https_1.HttpsError("invalid-argument", "student_user_id is required.");
    }
    if (studentUserId === callerId) {
        throw new https_1.HttpsError("invalid-argument", "Cannot delete your own administrative account.");
    }
    const roleSnap = await firebaseAdmin_1.db.collection("user_roles").doc(studentUserId).get();
    if (roleSnap.exists && roleSnap.data()?.role !== "student") {
        throw new https_1.HttpsError("permission-denied", "Only student accounts can be deleted via this endpoint.");
    }
    const profileSnap = await firebaseAdmin_1.db.collection("profiles").doc(studentUserId).get();
    const username = String(profileSnap.data()?.username ?? "").toLowerCase();
    await firebaseAdmin_1.db
        .collection("audit_logs")
        .add({
        actor_id: callerId,
        action: "DELETE_STUDENT_INITIATED",
        entity_type: "student",
        entity_id: studentUserId,
        metadata: { request_id: requestId },
        created_at: new Date().toISOString(),
    })
        .catch(() => undefined);
    // Step 1: Delete Firebase Auth user first (idempotent if already absent)
    try {
        await firebaseAdmin_1.auth.deleteUser(studentUserId);
    }
    catch (authErr) {
        const code = authErr?.code;
        if (code !== "auth/user-not-found") {
            await firebaseAdmin_1.db
                .collection("audit_logs")
                .add({
                actor_id: callerId,
                action: "DELETE_STUDENT_RECONCILIATION_REQUIRED",
                entity_type: "student",
                entity_id: studentUserId,
                metadata: { request_id: requestId, error: String(authErr) },
                created_at: new Date().toISOString(),
            })
                .catch(() => undefined);
            throw new https_1.HttpsError("unavailable", "Unable to delete Auth user; database records preserved.");
        }
    }
    // Step 2: Delete Firestore student-owned records in batches
    const batch = firebaseAdmin_1.db.batch();
    batch.delete(firebaseAdmin_1.db.collection("profiles").doc(studentUserId));
    batch.delete(firebaseAdmin_1.db.collection("user_roles").doc(studentUserId));
    batch.delete(firebaseAdmin_1.db.collection("students").doc(studentUserId));
    if (username) {
        batch.delete(firebaseAdmin_1.db.collection("usernames").doc(username));
    }
    const queryTargets = [
        ["course_enrollments", "student_id"],
        ["quiz_attempts", "student_id"],
        ["student_progress", "student_id"],
        ["student_activities", "student_id"],
        ["student_saved_codes", "student_id"],
        ["practical_submissions", "student_id"],
        ["resource_views", "student_id"],
        ["discussion_likes", "user_id"],
    ];
    for (const [col, field] of queryTargets) {
        const snap = await firebaseAdmin_1.db.collection(col).where(field, "==", studentUserId).get();
        snap.docs.forEach((d) => batch.delete(d.ref));
    }
    await batch.commit();
    await firebaseAdmin_1.db
        .collection("audit_logs")
        .add({
        actor_id: callerId,
        action: "DELETE_STUDENT_COMPLETED",
        entity_type: "student",
        entity_id: studentUserId,
        metadata: { request_id: requestId },
        created_at: new Date().toISOString(),
    })
        .catch(() => undefined);
    return {
        success: true,
        message: "Student account and authentication user permanently deleted",
        deleted_user_id: studentUserId,
    };
});
/**
 * Replaces Supabase Edge Function `create-subadmin`.
 */
exports.createSubAdmin = (0, https_1.onCall)(async (request) => {
    const callerId = await (0, firebaseAdmin_1.requireAdmin)(request);
    const body = (request.data || {});
    const username = String(body.username ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const fullName = String(body.full_name ?? "").trim() || `Sub-Admin ${username.toUpperCase()}`;
    const assignedCourses = Array.isArray(body.assigned_courses)
        ? [...new Set(body.assigned_courses.filter((id) => typeof id === "string" && id.trim() !== ""))]
        : [];
    if (!username || !password) {
        throw new https_1.HttpsError("invalid-argument", "Username and password are required.");
    }
    if (!SUBADMIN_USERNAME_REGEX.test(username)) {
        throw new https_1.HttpsError("invalid-argument", "Username must be 3-30 lowercase letters, numbers, dots, underscores or hyphens.");
    }
    if (password.length < 6) {
        throw new https_1.HttpsError("invalid-argument", "Password must be at least 6 characters.");
    }
    const email = `${username}@skillnova.edu`;
    let createdUid = null;
    try {
        const userRecord = await firebaseAdmin_1.auth.createUser({
            email,
            password,
            displayName: fullName,
            emailVerified: true,
        });
        createdUid = userRecord.uid;
        await firebaseAdmin_1.auth.setCustomUserClaims(createdUid, {
            role: "sub_admin",
            assignedCourses,
        });
        const nowIso = new Date().toISOString();
        const batch = firebaseAdmin_1.db.batch();
        batch.set(firebaseAdmin_1.db.collection("profiles").doc(createdUid), {
            id: createdUid,
            email,
            full_name: fullName,
            avatar_url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
            theme_preference: "dark",
            created_at: nowIso,
            updated_at: nowIso,
        });
        batch.set(firebaseAdmin_1.db.collection("user_roles").doc(createdUid), {
            id: createdUid,
            user_id: createdUid,
            role: "sub_admin",
            assigned_by: callerId,
            created_at: nowIso,
        });
        batch.set(firebaseAdmin_1.db.collection("sub_admins").doc(createdUid), {
            id: createdUid,
            user_id: createdUid,
            assigned_courses: assignedCourses,
            can_manage_courses: true,
            can_upload_resources: true,
            can_generate_ai: true,
            can_publish_opportunities: true,
            created_at: nowIso,
        });
        await batch.commit();
        return {
            success: true,
            user: {
                id: createdUid,
                email,
                full_name: fullName,
                role: "sub_admin",
                assigned_courses: assignedCourses,
            },
        };
    }
    catch (err) {
        if (createdUid) {
            await firebaseAdmin_1.auth.deleteUser(createdUid).catch(() => undefined);
        }
        if (err instanceof https_1.HttpsError)
            throw err;
        throw new https_1.HttpsError("internal", err instanceof Error ? err.message : "Failed to create sub-admin.");
    }
});
/**
 * Trusted server-side audit log writer so ordinary staff cannot fabricate
 * `actor_id`, `actor_email`, or historical audit entries via client writes.
 */
exports.recordAuditEvent = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Authentication is required.");
    }
    const uid = request.auth.uid;
    const tokenRole = String(request.auth.token?.role ?? "");
    let role = tokenRole;
    if (!role) {
        const [rolesDoc, userRolesDoc, adminDoc] = await Promise.all([
            firebaseAdmin_1.db.collection("roles").doc(uid).get(),
            firebaseAdmin_1.db.collection("user_roles").doc(uid).get(),
            firebaseAdmin_1.db.collection("admins").doc(uid).get(),
        ]);
        role =
            String(rolesDoc.data()?.role ?? "") ||
                String(userRolesDoc.data()?.role ?? "") ||
                (adminDoc.exists && adminDoc.data()?.active !== false ? "admin" : "");
    }
    if (role !== "super_admin" && role !== "admin" && role !== "sub_admin") {
        throw new https_1.HttpsError("permission-denied", "Staff privileges required to record audit events.");
    }
    const body = (request.data || {});
    const action = String(body.action ?? "").trim().slice(0, 120);
    if (!action) {
        throw new https_1.HttpsError("invalid-argument", "action is required.");
    }
    const docData = {
        actor_id: uid,
        actor_email: String(request.auth.token?.email ?? ""),
        actor_role: role,
        action,
        entity_type: body.entity_type ? String(body.entity_type).slice(0, 64) : "system",
        entity_id: body.entity_id ? String(body.entity_id).slice(0, 128) : null,
        course_id: body.course_id ? String(body.course_id).slice(0, 128) : null,
        details: body.details ? String(body.details).slice(0, 2000) : action,
        metadata: typeof body.metadata === "object" && body.metadata !== null ? body.metadata : {},
        created_at: new Date().toISOString(),
    };
    const ref = await firebaseAdmin_1.db.collection("audit_logs").add(docData);
    return { success: true, id: ref.id };
});
//# sourceMappingURL=authAdmin.js.map