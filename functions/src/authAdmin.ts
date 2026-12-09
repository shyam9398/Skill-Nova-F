import * as crypto from "node:crypto";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore";
import * as admin from "firebase-admin";
import { auth, db, requireAdmin, AppRole } from "./firebaseAdmin";

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,50}$/;
const SUBADMIN_USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;

/**
 * Keeps Firebase Auth Custom Claims (`role`, `assignedCourses`) in sync with Firestore.
 */
export const syncUserRoleClaims = onDocumentWritten(
  "user_roles/{userId}",
  async (event) => {
    const userId = event.params.userId;
    const afterData = event.data?.after.data();
    if (!afterData) {
      await auth.setCustomUserClaims(userId, {}).catch(() => undefined);
      return;
    }

    const role = afterData.role as AppRole;
    let assignedCourses: string[] = [];
    if (role === "sub_admin") {
      const subAdminSnap = await db.collection("sub_admins").doc(userId).get();
      if (subAdminSnap.exists) {
        const raw = subAdminSnap.data()?.assigned_courses;
        if (Array.isArray(raw)) {
          assignedCourses = raw.filter((c): c is string => typeof c === "string");
        }
      }
    }

    await auth.setCustomUserClaims(userId, {
      role,
      ...(role === "sub_admin" ? { assignedCourses } : {}),
    });
  },
);

export const syncSubAdminCourseClaims = onDocumentWritten(
  "sub_admins/{userId}",
  async (event) => {
    const userId = event.params.userId;
    const afterData = event.data?.after.data();
    const roleSnap = await db.collection("user_roles").doc(userId).get();
    const role = roleSnap.data()?.role as AppRole | undefined;
    if (role !== "sub_admin") return;

    const assignedCourses = Array.isArray(afterData?.assigned_courses)
      ? afterData.assigned_courses.filter((c: unknown): c is string => typeof c === "string")
      : [];

    await auth.setCustomUserClaims(userId, {
      role: "sub_admin",
      assignedCourses,
    });
  },
);

/**
 * Replaces PostgreSQL trigger `handle_course_creation_assignment()`.
 * Automatically assigns a newly created course to the sub-admin who created it.
 */
export const onCourseCreatedAssignSubAdmin = onDocumentCreated(
  "courses/{courseId}",
  async (event) => {
    const courseId = event.params.courseId;
    const data = event.data?.data();
    const createdBy = typeof data?.created_by === "string" ? data.created_by.trim() : "";
    if (!createdBy) return;

    const roleSnap = await db.collection("user_roles").doc(createdBy).get();
    if (roleSnap.data()?.role !== "sub_admin") return;

    await db
      .collection("sub_admins")
      .doc(createdBy)
      .set(
        {
          user_id: createdBy,
          assigned_courses: admin.firestore.FieldValue.arrayUnion(courseId),
        },
        { merge: true },
      );
  },
);

/**
 * Replaces Supabase Edge Function `create-student` + `create_student_records` RPC.
 */
export const createStudent = onCall(async (request) => {
  const callerId = await requireAdmin(request);
  const body = (request.data || {}) as Record<string, unknown>;
  const requestId = crypto.randomUUID();

  const username = String(body.username ?? "").trim();
  const password = String(body.password ?? "");
  const fullName = String(body.full_name ?? "").trim();
  const phoneNumber = String(body.phone_number ?? "").trim();
  const college = typeof body.college === "string" && body.college.trim() ? body.college.trim() : null;
  const branch = typeof body.branch === "string" && body.branch.trim() ? body.branch.trim() : null;
  const yearOfStudy =
    typeof body.year_of_study === "string" && body.year_of_study.trim() ? body.year_of_study.trim() : null;
  const courseIds = Array.isArray(body.course_ids)
    ? [...new Set(body.course_ids.filter((id): id is string => typeof id === "string" && id.trim() !== ""))]
    : [];

  if (!username || !password || !fullName) {
    throw new HttpsError("invalid-argument", "Username, password and full name are required.");
  }
  if (!USERNAME_REGEX.test(username)) {
    throw new HttpsError(
      "invalid-argument",
      "Username must be 3-50 characters and contain only letters, numbers, dots, underscores or hyphens.",
    );
  }
  if (password.length < 8) {
    throw new HttpsError("invalid-argument", "Password must contain at least 8 characters.");
  }

  const lowerUsername = username.toLowerCase();
  const email = `${lowerUsername}@student.skillnova.edu`;

  // Validate published courses before creating Auth user
  if (courseIds.length > 0) {
    const courseSnaps = await Promise.all(courseIds.map((id) => db.collection("courses").doc(id).get()));
    const allPublished = courseSnaps.every((s) => s.exists && s.data()?.is_published === true);
    if (!allPublished) {
      throw new HttpsError("invalid-argument", "One or more selected courses do not exist or are not published.");
    }
  }

  // Preflight uniqueness check
  const existingUsernameDoc = await db.collection("usernames").doc(lowerUsername).get();
  if (existingUsernameDoc.exists) {
    throw new HttpsError("already-exists", `Username "${username}" is already taken.`);
  }

  let createdUid: string | null = null;
  try {
    const userRecord = await auth.createUser({
      email,
      password,
      displayName: fullName,
      emailVerified: true,
    });
    createdUid = userRecord.uid;

    await auth.setCustomUserClaims(createdUid, { role: "student" });

    const nowIso = new Date().toISOString();
    await db.runTransaction(async (tx) => {
      const unameRef = db.collection("usernames").doc(lowerUsername);
      const unameSnap = await tx.get(unameRef);
      if (unameSnap.exists) {
        throw new HttpsError("already-exists", `Username "${username}" is already taken.`);
      }

      const profileRef = db.collection("profiles").doc(createdUid!);
      const roleRef = db.collection("user_roles").doc(createdUid!);
      const studentRef = db.collection("students").doc(createdUid!);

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
        const enrRef = db.collection("course_enrollments").doc(`${courseId}_${createdUid}`);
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
  } catch (err) {
    if (createdUid) {
      await auth.deleteUser(createdUid).catch((compErr) => {
        console.error("[createStudent] RECONCILIATION_REQUIRED", {
          request_id: requestId,
          caller_id: callerId,
          user_id: createdUid,
          error: String(compErr),
        });
      });
    }
    if (err instanceof HttpsError) throw err;
    const message = err instanceof Error ? err.message : "Failed to create student";
    if (message.toLowerCase().includes("already exists")) {
      throw new HttpsError("already-exists", `Username "${username}" is already registered.`);
    }
    throw new HttpsError("internal", message);
  }
});

/**
 * Replaces Supabase Edge Function `update-student`.
 */
export const updateStudent = onCall(async (request) => {
  await requireAdmin(request);
  const body = (request.data || {}) as Record<string, unknown>;

  const studentUserId = String(body.student_user_id ?? "").trim();
  const fullName = String(body.full_name ?? "").trim();
  const username = String(body.username ?? "").trim();
  const phoneNumber = typeof body.phone_number === "string" ? body.phone_number.trim() : "";
  const college = typeof body.college === "string" && body.college.trim() ? body.college.trim() : null;
  const branch = typeof body.branch === "string" && body.branch.trim() ? body.branch.trim() : null;
  const yearOfStudy =
    typeof body.year_of_study === "string" && body.year_of_study.trim() ? body.year_of_study.trim() : null;
  const newPassword = typeof body.new_password === "string" ? body.new_password : "";
  const confirmPassword = typeof body.confirm_password === "string" ? body.confirm_password : "";

  if (!studentUserId || !fullName || !username) {
    throw new HttpsError("invalid-argument", "student_user_id, full_name and username are required.");
  }
  if (!USERNAME_REGEX.test(username)) {
    throw new HttpsError("invalid-argument", "Invalid username format.");
  }
  if (newPassword || confirmPassword) {
    if (newPassword.length < 8) {
      throw new HttpsError("invalid-argument", "Password must contain at least 8 characters.");
    }
    if (newPassword !== confirmPassword) {
      throw new HttpsError("invalid-argument", "Passwords do not match.");
    }
  }

  const profileRef = db.collection("profiles").doc(studentUserId);
  const profileSnap = await profileRef.get();
  if (!profileSnap.exists) {
    throw new HttpsError("not-found", "Student profile not found.");
  }
  const roleSnap = await db.collection("user_roles").doc(studentUserId).get();
  if (roleSnap.data()?.role !== "student") {
    throw new HttpsError("failed-precondition", "Target user is not a student.");
  }

  const currentProfile = profileSnap.data()!;
  const oldLower = String(currentProfile.username ?? "").toLowerCase();
  const newLower = username.toLowerCase();
  const currentEmail = String(currentProfile.email ?? "");
  const usesSyntheticEmail =
    !currentEmail || currentEmail.toLowerCase().endsWith("@student.skillnova.edu");
  const nextEmail = usesSyntheticEmail ? `${newLower}@student.skillnova.edu` : currentEmail;

  if (oldLower !== newLower) {
    const dupSnap = await db.collection("usernames").doc(newLower).get();
    if (dupSnap.exists && dupSnap.data()?.uid !== studentUserId) {
      throw new HttpsError("already-exists", `Username "${username}" is already taken by another student.`);
    }
  }

  await auth.updateUser(studentUserId, {
    displayName: fullName,
    ...(nextEmail !== currentEmail ? { email: nextEmail, emailVerified: true } : {}),
    ...(newPassword ? { password: newPassword } : {}),
  });

  const nowIso = new Date().toISOString();
  await db.runTransaction(async (tx) => {
    if (oldLower && oldLower !== newLower) {
      tx.delete(db.collection("usernames").doc(oldLower));
    }
    tx.set(db.collection("usernames").doc(newLower), {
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
    tx.set(
      db.collection("students").doc(studentUserId),
      {
        user_id: studentUserId,
        college,
        branch,
        year_of_study: yearOfStudy,
      },
      { merge: true },
    );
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
export const deleteStudent = onCall(async (request) => {
  const callerId = await requireAdmin(request);
  const body = (request.data || {}) as Record<string, unknown>;
  const studentUserId = String(body.student_user_id ?? "").trim();
  const requestId = crypto.randomUUID();

  if (!studentUserId) {
    throw new HttpsError("invalid-argument", "student_user_id is required.");
  }
  if (studentUserId === callerId) {
    throw new HttpsError("invalid-argument", "Cannot delete your own administrative account.");
  }

  const roleSnap = await db.collection("user_roles").doc(studentUserId).get();
  if (roleSnap.exists && roleSnap.data()?.role !== "student") {
    throw new HttpsError("permission-denied", "Only student accounts can be deleted via this endpoint.");
  }

  const profileSnap = await db.collection("profiles").doc(studentUserId).get();
  const username = String(profileSnap.data()?.username ?? "").toLowerCase();

  await db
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
    await auth.deleteUser(studentUserId);
  } catch (authErr: unknown) {
    const code = (authErr as { code?: string })?.code;
    if (code !== "auth/user-not-found") {
      await db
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
      throw new HttpsError("unavailable", "Unable to delete Auth user; database records preserved.");
    }
  }

  // Step 2: Delete Firestore student-owned records in batches
  const batch = db.batch();
  batch.delete(db.collection("profiles").doc(studentUserId));
  batch.delete(db.collection("user_roles").doc(studentUserId));
  batch.delete(db.collection("students").doc(studentUserId));
  if (username) {
    batch.delete(db.collection("usernames").doc(username));
  }

  const queryTargets: Array<[string, string]> = [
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
    const snap = await db.collection(col).where(field, "==", studentUserId).get();
    snap.docs.forEach((d) => batch.delete(d.ref));
  }

  await batch.commit();

  await db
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
export const createSubAdmin = onCall(async (request) => {
  const callerId = await requireAdmin(request);
  const body = (request.data || {}) as Record<string, unknown>;

  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const fullName = String(body.full_name ?? "").trim() || `Sub-Admin ${username.toUpperCase()}`;
  const assignedCourses = Array.isArray(body.assigned_courses)
    ? [...new Set(body.assigned_courses.filter((id): id is string => typeof id === "string" && id.trim() !== ""))]
    : [];

  if (!username || !password) {
    throw new HttpsError("invalid-argument", "Username and password are required.");
  }
  if (!SUBADMIN_USERNAME_REGEX.test(username)) {
    throw new HttpsError(
      "invalid-argument",
      "Username must be 3-30 lowercase letters, numbers, dots, underscores or hyphens.",
    );
  }
  if (password.length < 6) {
    throw new HttpsError("invalid-argument", "Password must be at least 6 characters.");
  }

  const email = `${username}@skillnova.edu`;
  let createdUid: string | null = null;

  try {
    const userRecord = await auth.createUser({
      email,
      password,
      displayName: fullName,
      emailVerified: true,
    });
    createdUid = userRecord.uid;

    await auth.setCustomUserClaims(createdUid, {
      role: "sub_admin",
      assignedCourses,
    });

    const nowIso = new Date().toISOString();
    const batch = db.batch();
    batch.set(db.collection("profiles").doc(createdUid), {
      id: createdUid,
      email,
      full_name: fullName,
      avatar_url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
      theme_preference: "dark",
      created_at: nowIso,
      updated_at: nowIso,
    });
    batch.set(db.collection("user_roles").doc(createdUid), {
      id: createdUid,
      user_id: createdUid,
      role: "sub_admin",
      assigned_by: callerId,
      created_at: nowIso,
    });
    batch.set(db.collection("sub_admins").doc(createdUid), {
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
  } catch (err) {
    if (createdUid) {
      await auth.deleteUser(createdUid).catch(() => undefined);
    }
    if (err instanceof HttpsError) throw err;
    throw new HttpsError("internal", err instanceof Error ? err.message : "Failed to create sub-admin.");
  }
});

/**
 * Trusted server-side audit log writer so ordinary staff cannot fabricate
 * `actor_id`, `actor_email`, or historical audit entries via client writes.
 */
export const recordAuditEvent = onCall(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Authentication is required.");
  }
  const uid = request.auth.uid;
  const tokenRole = String(request.auth.token?.role ?? "");
  let role = tokenRole;
  if (!role) {
    const [rolesDoc, userRolesDoc, adminDoc] = await Promise.all([
      db.collection("roles").doc(uid).get(),
      db.collection("user_roles").doc(uid).get(),
      db.collection("admins").doc(uid).get(),
    ]);
    role =
      String(rolesDoc.data()?.role ?? "") ||
      String(userRolesDoc.data()?.role ?? "") ||
      (adminDoc.exists && adminDoc.data()?.active !== false ? "admin" : "");
  }

  if (role !== "super_admin" && role !== "admin" && role !== "sub_admin") {
    throw new HttpsError("permission-denied", "Staff privileges required to record audit events.");
  }

  const body = (request.data || {}) as Record<string, unknown>;
  const action = String(body.action ?? "").trim().slice(0, 120);
  if (!action) {
    throw new HttpsError("invalid-argument", "action is required.");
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

  const ref = await db.collection("audit_logs").add(docData);
  return { success: true, id: ref.id };
});
