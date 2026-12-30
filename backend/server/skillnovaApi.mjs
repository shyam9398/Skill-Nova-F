/**
 * SkillNova Spark-Compatible External Node.js API Adapter
 *
 * Implements all privileged backend operations (quiz scoring, leaderboard,
 * student/sub-admin management, audit logging, discussion likes, scheduled releases)
 * using firebase-admin against Cloud Firestore & Firebase Auth without requiring Blaze.
 */

import crypto from "node:crypto";

export const PROTECTED_SUPER_ADMIN_UID = "WrCuFWu6TDSRCzyBu7Hcw3htWwj1";
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,50}$/;
const SUBADMIN_USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getCorsHeaders(origin, allowedOriginsEnv) {
  const allowedList = (allowedOriginsEnv || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  let allowOrigin = "*";
  if (allowedList.length > 0) {
    allowOrigin = origin && allowedList.includes(origin) ? origin : allowedList[0];
  }
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Cron-Secret",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function createSkillNovaApi({ auth, db, FieldValue, env = process.env }) {
  async function resolveUserAuth(headers) {
    const rawAuth = headers?.authorization || headers?.Authorization || "";
    const match = String(rawAuth).match(/^Bearer\s+(.+)$/i);
    if (!match || !match[1]) {
      throw new ApiError(401, "unauthenticated", "Missing Authorization Bearer token.");
    }

    let decoded;
    try {
      decoded = await auth.verifyIdToken(match[1].trim());
    } catch {
      throw new ApiError(401, "unauthenticated", "Invalid or expired Firebase ID token.");
    }

    const uid = decoded.uid;
    const email = String(decoded.email || "");
    const tokenRole = typeof decoded.role === "string" ? decoded.role : null;
    const isTokenSuperAdmin = decoded.super_admin === true || tokenRole === "super_admin";

    const [rolesDoc, userRolesDoc, adminDoc] = await Promise.all([
      db.collection("roles").doc(uid).get(),
      db.collection("user_roles").doc(uid).get(),
      db.collection("admins").doc(uid).get(),
    ]);

    const rolesDocRole = rolesDoc.exists ? rolesDoc.data()?.role : null;
    const userRolesDocRole = userRolesDoc.exists ? userRolesDoc.data()?.role : null;
    const adminDocData = adminDoc.exists ? adminDoc.data() || {} : null;
    const isTrustedAdminDoc =
      adminDocData &&
      adminDocData.active !== false &&
      (adminDocData.status || "active") === "active" &&
      (adminDocData.uid || uid) === uid &&
      ["admin", "super_admin"].includes(adminDocData.role || "admin");

    let role = "student";
    if (
      isTokenSuperAdmin ||
      rolesDocRole === "super_admin" ||
      userRolesDocRole === "super_admin" ||
      (isTrustedAdminDoc && adminDocData?.role === "super_admin")
    ) {
      role = "super_admin";
    } else if (
      tokenRole === "admin" ||
      rolesDocRole === "admin" ||
      userRolesDocRole === "admin" ||
      isTrustedAdminDoc
    ) {
      role = "admin";
    } else if (
      tokenRole === "sub_admin" ||
      rolesDocRole === "sub_admin" ||
      userRolesDocRole === "sub_admin"
    ) {
      role = "sub_admin";
    } else if (tokenRole) {
      role = tokenRole;
    }

    return { uid, email, role };
  }

  async function requireAdmin(headers) {
    const caller = await resolveUserAuth(headers);
    if (caller.role !== "admin" && caller.role !== "super_admin") {
      throw new ApiError(403, "permission-denied", "Only Admin users can perform this action.");
    }
    return caller;
  }

  async function requireStaff(headers) {
    const caller = await resolveUserAuth(headers);
    if (caller.role !== "admin" && caller.role !== "super_admin" && caller.role !== "sub_admin") {
      throw new ApiError(403, "permission-denied", "Staff privileges required.");
    }
    return caller;
  }

  // 1. Quiz Submission (Firestore-authoritative, transactional first-attempt lock, idempotent)
  async function handleSubmitQuizAttempt(headers, body) {
    const { uid } = await resolveUserAuth(headers);
    const quizId = String(body.p_quiz_id ?? body.quiz_id ?? "").trim();
    const answers =
      body.p_answers && typeof body.p_answers === "object"
        ? body.p_answers
        : body.answers && typeof body.answers === "object"
          ? body.answers
          : {};
    const timeSpentSeconds = Math.max(
      0,
      Number(body.p_time_spent_seconds ?? body.time_spent_seconds ?? 0) || 0,
    );
    const isPractice = Boolean(body.p_is_practice ?? body.is_practice ?? false);
    const clientSubmissionId = String(
      body.client_submission_id ?? body.p_client_submission_id ?? "",
    ).trim();

    if (!quizId) {
      throw new ApiError(400, "invalid-argument", "quiz_id is required.");
    }
    if (clientSubmissionId && !/^[a-zA-Z0-9._-]{8,100}$/.test(clientSubmissionId)) {
      throw new ApiError(400, "invalid-argument", "Invalid client_submission_id format.");
    }

    const [quizSnap, profileSnap, questionsSnap] = await Promise.all([
      db.collection("quizzes").doc(quizId).get(),
      db.collection("profiles").doc(uid).get(),
      db.collection("quiz_questions").where("quiz_id", "==", quizId).orderBy("order_index", "asc").get(),
    ]);

    if (!quizSnap.exists) {
      throw new ApiError(404, "not-found", "Quiz not found.");
    }

    const quizData = quizSnap.data() || {};
    const studentName = String(profileSnap.data()?.full_name ?? "Student");
    const questionDocs = questionsSnap.docs;

    const answerKeySnaps = await Promise.all(
      questionDocs.map((q) => db.collection("quiz_answer_keys").doc(q.id).get()),
    );
    const keyMap = new Map(answerKeySnaps.map((s) => [s.id, s.data() || {}]));

    const allowAnswerReveal = quizData.status === "closed";
    let totalMarks = 0;
    let score = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    const breakdown = [];

    for (const qDoc of questionDocs) {
      const q = qDoc.data() || {};
      const ak = keyMap.get(qDoc.id) || {};
      const marks = Number(q.marks) || 1;
      totalMarks += marks;

      const correctAnswer = String(ak.correct_answer ?? q.correct_answer ?? "").trim();
      const explanation = String(ak.explanation ?? q.explanation ?? "");
      const submitted = typeof answers[qDoc.id] === "string" ? answers[qDoc.id].trim() : "";

      let isCorrect = false;
      if (!submitted) {
        unansweredCount += 1;
      } else if (submitted.toLowerCase() === correctAnswer.toLowerCase()) {
        isCorrect = true;
        correctCount += 1;
        score += marks;
      } else {
        incorrectCount += 1;
      }

      breakdown.push({
        question_id: qDoc.id,
        submitted,
        is_correct: isCorrect,
        marks,
        ...(allowAnswerReveal ? { correct_answer: correctAnswer, explanation } : {}),
      });
    }

    const totalQuestions = questionDocs.length;
    const computedTotalMarks = totalMarks || Number(quizData.total_marks) || 100;
    const accuracy =
      computedTotalMarks > 0 ? Math.round((score / computedTotalMarks) * 10000) / 100 : 0;
    const nowIso = new Date().toISOString();

    const idemKeyId = clientSubmissionId
      ? `${quizId}_${uid}_${clientSubmissionId}`
      : null;
    const lockId = `${quizId}_${uid}`;
    const lockRef = db.collection("quiz_attempt_locks").doc(lockId);

    // Pre-transaction check for legacy/migrated first attempts when no lock doc exists yet
    // (avoids running a range query inside the Firestore transaction, which locks across all students).
    let hadMigratedFirstAttempt = false;
    if (!isPractice) {
      const preLockSnap = await lockRef.get();
      if (!preLockSnap.exists) {
        const legacyFirstSnap = await db
          .collection("quiz_attempts")
          .where("quiz_id", "==", quizId)
          .where("student_id", "==", uid)
          .where("is_first_attempt", "==", true)
          .limit(1)
          .get();
        hadMigratedFirstAttempt = !legacyFirstSnap.empty;
      }
    }

    const txResult = await db.runTransaction(async (tx) => {
      if (idemKeyId) {
        const idemRef = db.collection("quiz_submission_keys").doc(idemKeyId);
        const idemSnap = await tx.get(idemRef);
        if (idemSnap.exists && idemSnap.data()?.attempt_id) {
          const existingAttemptRef = db
            .collection("quiz_attempts")
            .doc(String(idemSnap.data().attempt_id));
          const existingAttemptSnap = await tx.get(existingAttemptRef);
          if (existingAttemptSnap.exists) {
            return {
              deduplicated: true,
              attempt: existingAttemptSnap.data(),
            };
          }
        }
      }

      const lockSnap = !isPractice ? await tx.get(lockRef) : null;
      const isFirst = !isPractice && !hadMigratedFirstAttempt && !lockSnap?.exists;
      const attemptId = crypto.randomUUID();

      const attemptDoc = {
        id: attemptId,
        quiz_id: quizId,
        course_id: quizData.course_id || null,
        student_id: uid,
        student_name: studentName,
        score,
        total_marks: computedTotalMarks,
        total_questions: totalQuestions,
        correct_count: correctCount,
        incorrect_count: incorrectCount,
        unanswered_count: unansweredCount,
        accuracy,
        answers,
        is_first_attempt: isFirst,
        is_practice: isPractice,
        status: "completed",
        time_spent_seconds: timeSpentSeconds,
        completed_at: nowIso,
        ...(clientSubmissionId ? { client_submission_id: clientSubmissionId } : {}),
      };

      if (isFirst) {
        tx.set(lockRef, {
          quiz_id: quizId,
          student_id: uid,
          attempt_id: attemptId,
          created_at: nowIso,
        });
      }
      tx.set(db.collection("quiz_attempts").doc(attemptId), attemptDoc);
      if (idemKeyId) {
        tx.set(db.collection("quiz_submission_keys").doc(idemKeyId), {
          attempt_id: attemptId,
          quiz_id: quizId,
          student_id: uid,
          created_at: nowIso,
        });
      }

      return { deduplicated: false, attempt: attemptDoc };
    });

    const savedAttempt = txResult.attempt;
    let rank = null;
    let totalParticipants = null;
    let leaderboardUnavailable = false;

    try {
      const allFirstSnap = await db
        .collection("quiz_attempts")
        .where("quiz_id", "==", quizId)
        .where("is_first_attempt", "==", true)
        .orderBy("score", "desc")
        .orderBy("accuracy", "desc")
        .orderBy("time_spent_seconds", "asc")
        .get();

      totalParticipants = allFirstSnap.size || 1;
      const rankIdx = allFirstSnap.docs.findIndex((d) => d.data().student_id === uid);
      rank = rankIdx >= 0 ? rankIdx + 1 : 1;
    } catch {
      leaderboardUnavailable = true;
    }

    return {
      attempt_id: savedAttempt.id,
      quiz_id: savedAttempt.quiz_id,
      student_id: savedAttempt.student_id,
      student_name: savedAttempt.student_name,
      score: savedAttempt.score,
      total_marks: savedAttempt.total_marks,
      total_questions: savedAttempt.total_questions,
      correct_count: savedAttempt.correct_count,
      incorrect_count: savedAttempt.incorrect_count,
      unanswered_count: savedAttempt.unanswered_count,
      accuracy: savedAttempt.accuracy,
      is_first_attempt: savedAttempt.is_first_attempt,
      is_practice: savedAttempt.is_practice,
      time_spent_seconds: savedAttempt.time_spent_seconds,
      completed_at: savedAttempt.completed_at,
      deduplicated: txResult.deduplicated,
      breakdown,
      rank,
      total_participants: totalParticipants,
      ...(leaderboardUnavailable ? { leaderboard_unavailable: true } : {}),
    };
  }

  // 2. Global Leaderboard (strips private answers)
  async function handleGetQuizLeaderboard(headers, body) {
    await resolveUserAuth(headers);
    const quizId = String(body.p_quiz_id ?? body.quiz_id ?? "").trim();
    if (!quizId) {
      throw new ApiError(400, "invalid-argument", "quiz_id is required.");
    }

    const snap = await db
      .collection("quiz_attempts")
      .where("quiz_id", "==", quizId)
      .where("is_first_attempt", "==", true)
      .orderBy("score", "desc")
      .orderBy("accuracy", "desc")
      .orderBy("time_spent_seconds", "asc")
      .get();

    const rawEntries = snap.docs.map((d) => {
      const a = d.data();
      return {
        student_id: String(a.student_id || ""),
        student_name: String(a.student_name || "Student"),
        score: Number(a.score) || 0,
        total_marks: Number(a.total_marks) || 100,
        accuracy: Number(a.accuracy) || 0,
        time_spent_seconds: Number(a.time_spent_seconds) || 0,
        completed_at: a.completed_at || null,
      };
    });

    const uniqueIds = Array.from(new Set(rawEntries.map((e) => e.student_id).filter(Boolean)));
    const profileSnaps = await Promise.all(
      uniqueIds.map((id) => db.collection("profiles").doc(id).get()),
    );
    const avatarMap = new Map(
      profileSnaps.map((s) => [s.id, s.exists ? String(s.data()?.avatar_url || "") : ""]),
    );

    let lastRank = 1;
    return rawEntries.map((entry, idx) => {
      let rank = idx + 1;
      if (idx > 0) {
        const prev = rawEntries[idx - 1];
        if (
          entry.score === prev.score &&
          entry.accuracy === prev.accuracy &&
          entry.time_spent_seconds === prev.time_spent_seconds
        ) {
          rank = lastRank;
        }
      }
      lastRank = rank;
      return {
        ...entry,
        student_avatar: avatarMap.get(entry.student_id) || undefined,
        rank,
      };
    });
  }

  // 3. Student & Sub-Admin Provisioning (Admin-only)
  async function handleCreateStudent(headers, body) {
    const caller = await requireAdmin(headers);
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    const fullName = String(body.full_name ?? "").trim();
    const phoneNumber = typeof body.phone_number === "string" ? body.phone_number.trim() : "";
    const college = typeof body.college === "string" ? body.college.trim() : null;
    const branch = typeof body.branch === "string" ? body.branch.trim() : null;
    const yearOfStudy = typeof body.year_of_study === "string" ? body.year_of_study.trim() : null;
    const courseIds = Array.isArray(body.course_ids)
      ? body.course_ids.map((c) => String(c).trim()).filter(Boolean)
      : [];

    if (!USERNAME_REGEX.test(username)) {
      throw new ApiError(400, "invalid-argument", "Invalid username format.");
    }
    if (password.length < 8) {
      throw new ApiError(400, "invalid-argument", "Password must be at least 8 characters.");
    }
    if (!fullName) {
      throw new ApiError(400, "invalid-argument", "full_name is required.");
    }

    const lowerUsername = username.toLowerCase();
    const email = `${lowerUsername}@student.skillnova.edu`;

    if (courseIds.length > 0) {
      const courseSnaps = await Promise.all(
        courseIds.map((cid) => db.collection("courses").doc(cid).get()),
      );
      if (!courseSnaps.every((s) => s.exists && s.data()?.is_published === true)) {
        throw new ApiError(
          400,
          "invalid-argument",
          "One or more selected courses do not exist or are not published.",
        );
      }
    }

    const existingUsernameDoc = await db.collection("usernames").doc(lowerUsername).get();
    if (existingUsernameDoc.exists) {
      throw new ApiError(409, "already-exists", `Username "${username}" is already taken.`);
    }

    let createdUid = null;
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
          throw new ApiError(409, "already-exists", `Username "${username}" is already taken.`);
        }

        tx.set(unameRef, { uid: createdUid, username, email, created_at: nowIso });
        tx.set(db.collection("profiles").doc(createdUid), {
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
        tx.set(db.collection("user_roles").doc(createdUid), {
          id: createdUid,
          user_id: createdUid,
          role: "student",
          assigned_by: caller.uid,
          created_at: nowIso,
        });
        tx.set(db.collection("students").doc(createdUid), {
          id: createdUid,
          user_id: createdUid,
          college,
          branch,
          year_of_study: yearOfStudy,
          phone: phoneNumber || null,
          status: "active",
          created_at: nowIso,
          updated_at: nowIso,
        });

        for (const cid of courseIds) {
          const enrId = `${createdUid}_${cid}`;
          tx.set(db.collection("course_enrollments").doc(enrId), {
            id: enrId,
            student_id: createdUid,
            course_id: cid,
            status: "enrolled",
            enrolled_at: nowIso,
          });
        }
      });

      return {
        success: true,
        user: {
          id: createdUid,
          username,
          email,
          full_name: fullName,
          phone_number: phoneNumber || null,
          role: "student",
        },
      };
    } catch (err) {
      if (createdUid) {
        await auth.deleteUser(createdUid).catch(() => undefined);
      }
      if (err instanceof ApiError) throw err;
      throw new ApiError(500, "internal", err instanceof Error ? err.message : "Failed to create student.");
    }
  }

  async function handleUpdateStudent(headers, body) {
    await requireAdmin(headers);
    const studentUserId = String(body.student_user_id ?? "").trim();
    if (!studentUserId) {
      throw new ApiError(400, "invalid-argument", "student_user_id is required.");
    }

    const roleSnap = await db.collection("user_roles").doc(studentUserId).get();
    if (!roleSnap.exists || roleSnap.data()?.role !== "student") {
      throw new ApiError(400, "failed-precondition", "Target user is not a student.");
    }

    const profileRef = db.collection("profiles").doc(studentUserId);
    const profileSnap = await profileRef.get();
    const currentProfile = profileSnap.data() || {};

    const username = String(body.username ?? currentProfile.username ?? "").trim();
    const fullName = String(body.full_name ?? currentProfile.full_name ?? "").trim();
    const phoneNumber = String(body.phone_number ?? currentProfile.phone_number ?? "").trim();
    const college = body.college !== undefined ? body.college : null;
    const branch = body.branch !== undefined ? body.branch : null;
    const yearOfStudy = body.year_of_study !== undefined ? body.year_of_study : null;
    const newPassword = typeof body.new_password === "string" ? body.new_password : "";

    if (!USERNAME_REGEX.test(username)) {
      throw new ApiError(400, "invalid-argument", "Invalid username format.");
    }

    const oldLower = String(currentProfile.username || "").trim().toLowerCase();
    const newLower = username.toLowerCase();
    const currentEmail = String(currentProfile.email || "");
    const usesSyntheticEmail =
      !currentEmail || currentEmail.toLowerCase().endsWith("@student.skillnova.edu");
    const nextEmail = usesSyntheticEmail ? `${newLower}@student.skillnova.edu` : currentEmail;

    if (oldLower !== newLower) {
      const dupSnap = await db.collection("usernames").doc(newLower).get();
      if (dupSnap.exists && dupSnap.data()?.uid !== studentUserId) {
        throw new ApiError(409, "already-exists", `Username "${username}" is already taken.`);
      }
    }

    await auth.updateUser(studentUserId, {
      displayName: fullName,
      ...(nextEmail !== currentEmail ? { email: nextEmail, emailVerified: true } : {}),
      ...(newPassword && newPassword.length >= 8 ? { password: newPassword } : {}),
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
      tx.set(
        profileRef,
        {
          full_name: fullName,
          username,
          email: nextEmail,
          phone_number: phoneNumber || null,
          updated_at: nowIso,
        },
        { merge: true },
      );
      tx.set(
        db.collection("students").doc(studentUserId),
        {
          user_id: studentUserId,
          college,
          branch,
          year_of_study: yearOfStudy,
          phone: phoneNumber || null,
          updated_at: nowIso,
        },
        { merge: true },
      );
    });

    return {
      success: true,
      user: {
        id: studentUserId,
        full_name: fullName,
        username,
        email: nextEmail,
        phone_number: phoneNumber || null,
      },
    };
  }

  async function handleDeleteStudent(headers, body) {
    const caller = await requireAdmin(headers);
    const studentUserId = String(body.student_user_id ?? "").trim();
    if (!studentUserId) {
      throw new ApiError(400, "invalid-argument", "student_user_id is required.");
    }
    if (studentUserId === PROTECTED_SUPER_ADMIN_UID || studentUserId === caller.uid) {
      throw new ApiError(400, "failed-precondition", "Cannot delete protected or active caller account.");
    }

    const roleSnap = await db.collection("user_roles").doc(studentUserId).get();
    if (!roleSnap.exists || roleSnap.data()?.role !== "student") {
      throw new ApiError(400, "failed-precondition", "Target user is not a student.");
    }

    const profileSnap = await db.collection("profiles").doc(studentUserId).get();
    const username = String(profileSnap.data()?.username ?? "").trim().toLowerCase();

    await auth.deleteUser(studentUserId);

    const batch = db.batch();
    batch.delete(db.collection("students").doc(studentUserId));
    batch.delete(db.collection("user_roles").doc(studentUserId));
    batch.delete(db.collection("profiles").doc(studentUserId));
    if (username) {
      batch.delete(db.collection("usernames").doc(username));
    }
    batch.set(db.collection("audit_logs").doc(), {
      actor_id: caller.uid,
      action: "DELETE_STUDENT_COMPLETED",
      entity_type: "student",
      entity_id: studentUserId,
      created_at: new Date().toISOString(),
    });
    await batch.commit();

    return { success: true };
  }

  async function handleCreateSubAdmin(headers, body) {
    const caller = await requireAdmin(headers);
    const rawUsername = String(body.username ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const fullName = String(body.full_name ?? "").trim();
    const assignedCourses = Array.isArray(body.assigned_courses)
      ? body.assigned_courses.map((c) => String(c))
      : [];

    if (!SUBADMIN_USERNAME_REGEX.test(rawUsername)) {
      throw new ApiError(400, "invalid-argument", "Invalid sub-admin username format.");
    }
    if (password.length < 8) {
      throw new ApiError(400, "invalid-argument", "Password must be at least 8 characters.");
    }

    const email = String(body.email ?? `${rawUsername}@subadmin.skillnova.edu`).trim().toLowerCase();
    const createdUser = await auth.createUser({
      email,
      password,
      displayName: fullName || rawUsername,
      emailVerified: true,
    });
    const createdUid = createdUser.uid;
    await auth.setCustomUserClaims(createdUid, { role: "sub_admin", assignedCourses });

    const nowIso = new Date().toISOString();
    const batch = db.batch();
    batch.set(db.collection("profiles").doc(createdUid), {
      id: createdUid,
      email,
      username: rawUsername,
      full_name: fullName || rawUsername,
      theme_preference: "dark",
      created_at: nowIso,
      updated_at: nowIso,
    });
    batch.set(db.collection("user_roles").doc(createdUid), {
      id: createdUid,
      user_id: createdUid,
      role: "sub_admin",
      assigned_by: caller.uid,
      created_at: nowIso,
    });
    batch.set(db.collection("sub_admins").doc(createdUid), {
      id: createdUid,
      user_id: createdUid,
      assigned_courses: assignedCourses,
      created_at: nowIso,
    });
    await batch.commit();

    return {
      success: true,
      user: {
        id: createdUid,
        email,
        full_name: fullName || rawUsername,
        role: "sub_admin",
        assigned_courses: assignedCourses,
      },
    };
  }

  // 4. Audit Logging (Staff-only, verified identity)
  async function handleRecordAuditEvent(headers, body) {
    const caller = await requireStaff(headers);
    const action = String(body.action ?? "").trim().slice(0, 120);
    if (!action) {
      throw new ApiError(400, "invalid-argument", "action is required.");
    }

    const ref = await db.collection("audit_logs").add({
      actor_id: caller.uid,
      actor_email: caller.email,
      actor_role: caller.role,
      action,
      entity_type: body.entity_type ? String(body.entity_type).slice(0, 64) : "system",
      entity_id: body.entity_id ? String(body.entity_id).slice(0, 128) : null,
      course_id: body.course_id ? String(body.course_id).slice(0, 128) : null,
      details: body.details ? String(body.details).slice(0, 2000) : action,
      metadata: typeof body.metadata === "object" && body.metadata !== null ? body.metadata : {},
      created_at: new Date().toISOString(),
    });

    return { success: true, id: ref.id };
  }

  // 5. Discussion Like Toggle (Authenticated, transactional)
  async function handleToggleDiscussionLike(headers, body) {
    const { uid } = await resolveUserAuth(headers);
    const postId = String(body.post_id ?? body.p_post_id ?? "").trim();
    if (!postId) {
      throw new ApiError(400, "invalid-argument", "post_id is required.");
    }

    const postRef = db.collection("discussion_posts").doc(postId);
    const likeRef = db.collection("discussion_likes").doc(`${postId}_${uid}`);

    return db.runTransaction(async (tx) => {
      const [postSnap, likeSnap] = await Promise.all([tx.get(postRef), tx.get(likeRef)]);
      if (!postSnap.exists) {
        throw new ApiError(404, "not-found", "Discussion post not found.");
      }
      const post = postSnap.data() || {};
      const likedBy = Array.isArray(post.liked_by) ? [...post.liked_by] : [];

      if (likeSnap.exists) {
        tx.delete(likeRef);
        const nextLikedBy = likedBy.filter((id) => id !== uid);
        tx.update(postRef, {
          likes_count: Math.max(0, Number(post.likes_count || 1) - 1),
          liked_by: nextLikedBy,
        });
        return { liked: false, likes_count: nextLikedBy.length, liked_by: nextLikedBy };
      }

      tx.set(likeRef, { post_id: postId, user_id: uid, created_at: new Date().toISOString() });
      const nextLikedBy = likedBy.includes(uid) ? likedBy : [...likedBy, uid];
      tx.update(postRef, {
        likes_count: Number(post.likes_count || 0) + 1,
        liked_by: nextLikedBy,
      });
      return { liked: true, likes_count: nextLikedBy.length, liked_by: nextLikedBy };
    });
  }

  // 6. Scheduled Releases (Cron Secret OR Admin-only)
  async function handleProcessScheduledReleases(headers, _body, { cronOnly = false } = {}) {
    const cronHeader = String(headers?.["x-cron-secret"] || headers?.["X-Cron-Secret"] || "").trim();
    const authHeader = String(headers?.authorization || headers?.Authorization || "").trim();
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const bearerSecret = bearerMatch ? bearerMatch[1].trim() : "";
    const configuredSecret = String(env.CRON_SECRET || "").trim();
    const validCron = Boolean(
      configuredSecret &&
        ((cronHeader && cronHeader === configuredSecret) ||
          (bearerSecret && bearerSecret === configuredSecret)),
    );
    if (!validCron) {
      if (cronOnly) {
        throw new ApiError(401, "unauthenticated", "Invalid or missing cron secret.");
      }
      await requireAdmin(headers);
    }

    const nowIso = new Date().toISOString();
    const collections = [
      "topics",
      "learning_resources",
      "presentations",
      "flashcards",
      "interview_questions",
      "saturday_special",
      "saturday_special_resources",
    ];
    const ops = [];

    for (const col of collections) {
      const dueSnap = await db
        .collection(col)
        .where("release_status", "==", "scheduled")
        .where("scheduled_release_at", "<=", nowIso)
        .get();
      for (const docSnap of dueSnap.docs) {
        ops.push((b) =>
          b.update(docSnap.ref, {
            release_status: "released",
            is_published: true,
            released_at: nowIso,
            updated_at: nowIso,
          }),
        );
      }
    }

    const expiredSnap = await db
      .collection("notifications")
      .where("expires_at", "<=", nowIso)
      .get();
    for (const docSnap of expiredSnap.docs) {
      ops.push((b) => b.delete(docSnap.ref));
    }

    for (let i = 0; i < ops.length; i += 400) {
      const batch = db.batch();
      for (const fn of ops.slice(i, i + 400)) fn(batch);
      await batch.commit();
    }

    return {
      success: true,
      processedOperations: ops.length,
      expiredNotificationsDeleted: expiredSnap.size,
      FieldValueUsed: Boolean(FieldValue),
    };
  }

  // 2b. Quiz Study Guide Solutions (staff, closed quiz, or student with completed attempt)
  async function handleGetQuizStudyGuide(headers, body) {
    const caller = await resolveUserAuth(headers);
    const quizId = String(body.quiz_id ?? body.p_quiz_id ?? "").trim();
    if (!quizId) {
      throw new ApiError(400, "invalid-argument", "quiz_id is required.");
    }

    const quizSnap = await db.collection("quizzes").doc(quizId).get();
    if (!quizSnap.exists) {
      throw new ApiError(404, "not-found", "Quiz not found.");
    }
    const quizData = quizSnap.data() || {};
    const isStaff =
      caller.role === "admin" || caller.role === "super_admin" || caller.role === "sub_admin";

    if (!isStaff) {
      const nowMs = Date.now();
      const startMs = quizData.start_time ? new Date(quizData.start_time).getTime() : NaN;
      const endMs = quizData.end_time ? new Date(quizData.end_time).getTime() : NaN;
      const isClosed =
        quizData.status === "closed" || (Number.isFinite(endMs) && nowMs > endMs);
      const isUpcoming =
        !isClosed &&
        (Number.isFinite(startMs) ? nowMs < startMs : quizData.status === "upcoming");
      if (!isClosed) {
        if (isUpcoming) {
          throw new ApiError(
            403,
            "permission-denied",
            "Study guide answers are not available for upcoming quizzes.",
          );
        }
        const attemptsSnap = await db
          .collection("quiz_attempts")
          .where("quiz_id", "==", quizId)
          .where("student_id", "==", caller.uid)
          .get();
        const hasCompletedAttempt = attemptsSnap.docs.some((d) => {
          const status = d.data()?.status;
          return !status || status === "completed";
        });
        if (!hasCompletedAttempt) {
          throw new ApiError(
            403,
            "permission-denied",
            "Study guide answers are only available after submitting the quiz or after the quiz closes.",
          );
        }
      }
    }

    const questionsSnap = await db
      .collection("quiz_questions")
      .where("quiz_id", "==", quizId)
      .get();
    const answerKeySnaps = await Promise.all(
      questionsSnap.docs.map((q) => db.collection("quiz_answer_keys").doc(q.id).get()),
    );
    const keyMap = new Map(answerKeySnaps.map((s) => [s.id, s.data() || {}]));

    const solutions = questionsSnap.docs.map((qDoc) => {
      const q = qDoc.data() || {};
      const ak = keyMap.get(qDoc.id) || {};
      return {
        question_id: qDoc.id,
        correct_answer: String(ak.correct_answer ?? q.correct_answer ?? "").trim(),
        explanation: String(ak.explanation ?? q.explanation ?? "").trim(),
      };
    });

    return {
      quiz_id: quizId,
      solutions,
    };
  }

  async function handleCheckUsernameAvailability(_headers, body) {
    const raw = String(body.username ?? "").trim().toLowerCase().replace(/\s+/g, "");
    if (!USERNAME_REGEX.test(raw)) {
      return { available: false, username: raw, reason: "Invalid username format." };
    }
    const unameSnap = await db.collection("usernames").doc(raw).get();
    if (unameSnap.exists) {
      return { available: false, username: raw };
    }
    const pendingSnap = await db
      .collection("student_access_requests")
      .where("username", "==", raw)
      .where("status", "==", "pending")
      .limit(1)
      .get();
    if (!pendingSnap.empty) {
      return { available: false, username: raw };
    }
    return { available: true, username: raw };
  }

  async function handleSubmitStudentAccessRequest(_headers, body) {
    const fullName = String(body.full_name ?? "").trim();
    const phone = String(body.phone ?? "").trim();
    const rawUsername = String(body.username ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const paymentUpiId = String(body.payment_upi_id ?? "").trim();
    const paymentRef = String(body.payment_reference ?? "").trim();
    const targetCourse = String(body.target_course ?? "").trim();
    const targetCourseId = String(body.target_course_id ?? "").trim();
    const screenshotPath = String(body.payment_screenshot_path ?? "").trim();
    const screenshotBucket = String(body.payment_screenshot_bucket ?? "skillnova-form-submissions").trim();

    if (!fullName) {
      throw new ApiError(400, "invalid-argument", "Full Name is required.");
    }
    if (!phone || phone.replace(/\D/g, "").length < 10) {
      throw new ApiError(400, "invalid-argument", "Valid Mobile Number is required.");
    }
    if (/\s/.test(rawUsername) || !USERNAME_REGEX.test(rawUsername)) {
      throw new ApiError(400, "invalid-argument", "Username must be 3-32 lowercase characters without spaces.");
    }
    if (password.length !== 8) {
      throw new ApiError(400, "invalid-argument", "Password must contain exactly 8 characters.");
    }
    if (!paymentUpiId || !paymentRef) {
      throw new ApiError(400, "invalid-argument", "Payment UPI ID and Transaction ID are required.");
    }

    const unameSnap = await db.collection("usernames").doc(rawUsername).get();
    if (unameSnap.exists) {
      throw new ApiError(409, "already-exists", `Username "${rawUsername}" is already taken.`);
    }
    const pendingSnap = await db
      .collection("student_access_requests")
      .where("username", "==", rawUsername)
      .where("status", "==", "pending")
      .limit(1)
      .get();
    if (!pendingSnap.empty) {
      throw new ApiError(409, "already-exists", `Username "${rawUsername}" already has a pending request.`);
    }

    const email = `${rawUsername}@student.skillnova.edu`;
    let pendingUid = null;
    try {
      const userRecord = await auth.createUser({
        email,
        password,
        displayName: fullName,
        disabled: true,
        emailVerified: true,
      });
      pendingUid = userRecord.uid;
    } catch (err) {
      if (err?.code === "auth/email-already-exists") {
        throw new ApiError(409, "already-exists", `Username "${rawUsername}" is already taken.`);
      }
      throw new ApiError(500, "internal", err instanceof Error ? err.message : "Failed to reserve student credentials.");
    }

    const nowIso = new Date().toISOString();
    const reqRef = db.collection("student_access_requests").doc();
    const reqData = {
      id: reqRef.id,
      full_name: fullName,
      username: rawUsername,
      email,
      phone,
      target_course: targetCourse || "Python",
      target_course_id: targetCourseId || "",
      payment_upi_id: paymentUpiId,
      payment_reference: paymentRef,
      payment_screenshot_path: screenshotPath,
      payment_screenshot_bucket: screenshotBucket,
      pending_uid: pendingUid,
      status: "pending",
      admin_note: "Submitted via public SkillNova Enroll & Access portal",
      created_at: nowIso,
    };

    try {
      await reqRef.set(reqData);
      return { success: true, request: reqData };
    } catch (err) {
      if (pendingUid) {
        await auth.deleteUser(pendingUid).catch(() => undefined);
      }
      throw new ApiError(500, "internal", err instanceof Error ? err.message : "Failed to save access request.");
    }
  }

  async function handleApproveStudentAccessRequest(headers, body) {
    const caller = await requireAdmin(headers);
    const requestId = String(body.request_id ?? "").trim();
    const assignedBatch = String(body.assigned_batch ?? "Batch 2027").trim();
    const assignedCourseId = String(body.assigned_course_id ?? "").trim();
    const adminNote = String(body.admin_note ?? "Approved by Administrator. Student account activated.").trim();

    if (!requestId) {
      throw new ApiError(400, "invalid-argument", "request_id is required.");
    }

    const reqRef = db.collection("student_access_requests").doc(requestId);
    const reqSnap = await reqRef.get();
    if (!reqSnap.exists) {
      throw new ApiError(404, "not-found", "Access request not found.");
    }
    const req = reqSnap.data() || {};
    if (req.status === "rejected") {
      throw new ApiError(400, "failed-precondition", "Cannot approve a rejected access request.");
    }

    const username = String(req.username || String(req.email || "").split("@")[0] || "")
      .trim()
      .toLowerCase();
    if (!USERNAME_REGEX.test(username)) {
      throw new ApiError(400, "invalid-argument", "Access request does not have a valid username.");
    }
    const email = String(req.email || `${username}@student.skillnova.edu`).trim().toLowerCase();
    const courseId = assignedCourseId || String(req.target_course_id || "").trim();

    if (courseId) {
      const courseSnap = await db.collection("courses").doc(courseId).get();
      if (!courseSnap.exists) {
        throw new ApiError(400, "invalid-argument", "Selected course does not exist.");
      }
    }

    let uid = String(req.pending_uid || "").trim();
    if (!uid) {
      const existingUser = await auth.getUserByEmail(email).catch(() => null);
      if (existingUser) {
        uid = existingUser.uid;
      }
    }
    if (!uid) {
      throw new ApiError(
        400,
        "failed-precondition",
        "No pending authentication record found for this request. Please use Student Management to create the account.",
      );
    }

    const dupUnameSnap = await db.collection("usernames").doc(username).get();
    if (dupUnameSnap.exists && dupUnameSnap.data()?.uid !== uid) {
      throw new ApiError(409, "already-exists", `Username "${username}" is already assigned to another account.`);
    }

    await auth.updateUser(uid, {
      disabled: false,
      displayName: String(req.full_name || username),
      emailVerified: true,
    });
    await auth.setCustomUserClaims(uid, { role: "student" });

    const nowIso = new Date().toISOString();
    await db.runTransaction(async (tx) => {
      const unameRef = db.collection("usernames").doc(username);
      const unameSnap = await tx.get(unameRef);
      if (unameSnap.exists && unameSnap.data()?.uid !== uid) {
        throw new ApiError(409, "already-exists", `Username "${username}" is already taken.`);
      }

      tx.set(unameRef, { uid, username, email, created_at: nowIso }, { merge: true });
      tx.set(
        db.collection("profiles").doc(uid),
        {
          id: uid,
          email,
          full_name: String(req.full_name || username),
          username,
          phone_number: String(req.phone || "") || null,
          avatar_url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
          theme_preference: "light",
          created_at: nowIso,
          updated_at: nowIso,
        },
        { merge: true },
      );
      tx.set(
        db.collection("user_roles").doc(uid),
        {
          id: uid,
          user_id: uid,
          role: "student",
          assigned_by: caller.uid,
          created_at: nowIso,
        },
        { merge: true },
      );
      tx.set(
        db.collection("students").doc(uid),
        {
          id: uid,
          user_id: uid,
          college: req.college || null,
          branch: req.branch || null,
          year_of_study: assignedBatch,
          phone: String(req.phone || "") || null,
          status: "active",
          created_at: nowIso,
          updated_at: nowIso,
        },
        { merge: true },
      );

      if (courseId) {
        const enrId = `${uid}_${courseId}`;
        tx.set(
          db.collection("course_enrollments").doc(enrId),
          {
            id: enrId,
            student_id: uid,
            course_id: courseId,
            status: "enrolled",
            enrolled_at: nowIso,
          },
          { merge: true },
        );
      }

      tx.update(reqRef, {
        status: "approved",
        assigned_batch: assignedBatch,
        assigned_course_id: courseId,
        reviewed_at: nowIso,
        reviewed_by: caller.uid,
        admin_note: adminNote,
        approved_uid: uid,
      });
    });

    return { success: true, uid, username, email };
  }

  async function handleRejectStudentAccessRequest(headers, body) {
    const caller = await requireAdmin(headers);
    const requestId = String(body.request_id ?? "").trim();
    const reason = String(body.reason ?? "Verification failed or payment reference unverified.").trim();
    if (!requestId) {
      throw new ApiError(400, "invalid-argument", "request_id is required.");
    }

    const reqRef = db.collection("student_access_requests").doc(requestId);
    const reqSnap = await reqRef.get();
    if (!reqSnap.exists) {
      throw new ApiError(404, "not-found", "Access request not found.");
    }
    const req = reqSnap.data() || {};
    const pendingUid = String(req.pending_uid || "").trim();

    if (pendingUid) {
      const profileSnap = await db.collection("profiles").doc(pendingUid).get();
      if (!profileSnap.exists) {
        await auth.deleteUser(pendingUid).catch(() => undefined);
      } else {
        await auth.updateUser(pendingUid, { disabled: true }).catch(() => undefined);
      }
    }

    await reqRef.update({
      status: "rejected",
      reviewed_at: new Date().toISOString(),
      reviewed_by: caller.uid,
      admin_note: reason,
    });

    return { success: true };
  }

  async function handleSyncExternalOpportunities(headers) {
    await requireAdmin(headers);

    const normalizeCanonicalUrl = (rawUrl) => {
      try {
        const u = new URL(String(rawUrl || "").trim());
        u.hash = "";
        ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref"].forEach((k) =>
          u.searchParams.delete(k),
        );
        return u.toString().replace(/\/+$/, "").toLowerCase();
      } catch {
        return String(rawUrl || "").trim().toLowerCase();
      }
    };

    const existingSnap = await db.collection("opportunities").get();
    const existingExternalIds = new Set();
    const existingCanonicalUrls = new Set();
    existingSnap.docs.forEach((d) => {
      const data = d.data() || {};
      if (data.external_id) existingExternalIds.add(String(data.external_id));
      const u = data.canonical_url || data.apply_url || data.apply_link;
      if (u) existingCanonicalUrls.add(normalizeCanonicalUrl(u));
    });

    const candidates = [];
    const fetchJsonWithTimeout = async (url) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(url, {
          headers: { Accept: "application/json", "User-Agent": "SkillNova-Portal/1.0" },
          signal: controller.signal,
        });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    // 1. Remotive Public Software Jobs API (free public API)
    const remotive = await fetchJsonWithTimeout(
      "https://remotive.com/api/remote-jobs?category=software-dev&limit=12",
    );
    if (Array.isArray(remotive?.jobs)) {
      for (const job of remotive.jobs) {
        const title = String(job.title || "").trim();
        const url = String(job.url || "").trim();
        if (!title || !url) continue;
        const isIntern = /intern/i.test(title) || /intern/i.test(String(job.job_type || ""));
        candidates.push({
          external_id: `remotive:${job.id}`,
          canonical_url: normalizeCanonicalUrl(url),
          source: "Remotive Public API",
          title,
          organization: String(job.company_name || "Tech Company").trim(),
          company: String(job.company_name || "Tech Company").trim(),
          type: isIntern ? "internship" : "job",
          category: isIntern ? "internship" : "job",
          location: String(job.candidate_required_location || "Remote").trim(),
          stipend_or_salary: String(job.salary || "Competitive").trim() || "Competitive",
          deadline: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
          description: String(job.description || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500),
          required_skills: Array.isArray(job.tags) && job.tags.length > 0 ? job.tags.slice(0, 6) : ["Software Engineering"],
          apply_url: url,
          apply_link: url,
        });
      }
    }

    // 2. Arbeitnow Public Job Board API (free public API)
    const arbeitnow = await fetchJsonWithTimeout("https://www.arbeitnow.com/api/job-board-api");
    if (Array.isArray(arbeitnow?.data)) {
      for (const job of arbeitnow.data.slice(0, 12)) {
        const title = String(job.title || "").trim();
        const url = String(job.url || "").trim();
        if (!title || !url) continue;
        const isIntern = /intern/i.test(title) || (Array.isArray(job.job_types) && job.job_types.some((t) => /intern/i.test(t)));
        candidates.push({
          external_id: `arbeitnow:${job.slug}`,
          canonical_url: normalizeCanonicalUrl(url),
          source: "Arbeitnow Public API",
          title,
          organization: String(job.company_name || "Tech Partner").trim(),
          company: String(job.company_name || "Tech Partner").trim(),
          type: isIntern ? "internship" : "job",
          category: isIntern ? "internship" : "job",
          location: String(job.location || (job.remote ? "Remote" : "Global")).trim(),
          stipend_or_salary: "Competitive",
          deadline: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
          description: String(job.description || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500),
          required_skills: Array.isArray(job.tags) && job.tags.length > 0 ? job.tags.slice(0, 6) : ["Engineering"],
          apply_url: url,
          apply_link: url,
        });
      }
    }

    let inserted = 0;
    let skippedDuplicates = 0;
    const nowIso = new Date().toISOString();

    for (const item of candidates) {
      if (existingExternalIds.has(item.external_id) || existingCanonicalUrls.has(item.canonical_url)) {
        skippedDuplicates += 1;
        continue;
      }
      existingExternalIds.add(item.external_id);
      existingCanonicalUrls.add(item.canonical_url);

      const docRef = db.collection("opportunities").doc();
      await docRef.set({
        id: docRef.id,
        ...item,
        is_active: false, // Pending admin review before student visibility
        approval_status: "pending",
        created_at: nowIso,
        updated_at: nowIso,
      });
      inserted += 1;
    }

    return {
      success: true,
      fetched: candidates.length,
      inserted,
      skippedDuplicates,
    };
  }

  const HANDLERS = {
    submitQuizAttempt: handleSubmitQuizAttempt,
    getQuizLeaderboard: handleGetQuizLeaderboard,
    getQuizStudyGuide: handleGetQuizStudyGuide,
    createStudent: handleCreateStudent,
    updateStudent: handleUpdateStudent,
    deleteStudent: handleDeleteStudent,
    createSubAdmin: handleCreateSubAdmin,
    recordAuditEvent: handleRecordAuditEvent,
    toggleDiscussionLike: handleToggleDiscussionLike,
    processScheduledReleases: handleProcessScheduledReleases,
    checkUsernameAvailability: handleCheckUsernameAvailability,
    submitStudentAccessRequest: handleSubmitStudentAccessRequest,
    approveStudentAccessRequest: handleApproveStudentAccessRequest,
    rejectStudentAccessRequest: handleRejectStudentAccessRequest,
    syncExternalOpportunities: handleSyncExternalOpportunities,
  };

  async function dispatch({ method, action, headers = {}, body = {} }) {
    const cors = getCorsHeaders(headers.origin || headers.Origin, env.ALLOWED_ORIGINS);
    if (method === "OPTIONS") {
      return { status: 204, headers: cors, body: null };
    }
    if (action === "health" && (method === "GET" || method === "POST")) {
      return { status: 200, headers: cors, body: { ok: true, mode: "spark-external-api" } };
    }
    const isVercelCronGet = action === "processScheduledReleases" && method === "GET";
    if (method !== "POST" && !isVercelCronGet) {
      return {
        status: 405,
        headers: cors,
        body: { error: { code: "method-not-allowed", message: "Use POST for API actions." } },
      };
    }

    const handler = HANDLERS[action];
    if (!handler) {
      return {
        status: 404,
        headers: cors,
        body: { error: { code: "not-found", message: `Unknown API action "${action}".` } },
      };
    }

    try {
      const data = isVercelCronGet
        ? await handleProcessScheduledReleases(headers, body || {}, { cronOnly: true })
        : await handler(headers, body || {});
      return { status: 200, headers: cors, body: { data } };
    } catch (err) {
      if (err instanceof ApiError) {
        return {
          status: err.status,
          headers: cors,
          body: { error: { code: err.code, message: err.message } },
        };
      }
      return {
        status: 500,
        headers: cors,
        body: { error: { code: "internal", message: err instanceof Error ? err.message : "Internal error" } },
      };
    }
  }

  return { dispatch, resolveUserAuth };
}
