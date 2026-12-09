import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { initializeApp, deleteApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator, doc, getDoc } from "firebase/firestore";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth";
import { startServer } from "../backend/server/server.mjs";
import { loadFirebaseAdmin } from "../scripts/migrate-supabase-to-firebase.mjs";

const DEMO_PROJECT_ID = "demo-skillnova-e2e";
const API_PORT = 8789;
const API_BASE = `http://127.0.0.1:${API_PORT}/api`;
const AUTH_EMULATOR_URL = "http://127.0.0.1:9099";

let httpServer = null;
let fbAdmin = null;
let adminAuth = null;
let adminDb = null;
let clientApp = null;
let clientAuth = null;
let clientDb = null;

async function mintEmulatorIdToken(email, password) {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-emulator-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const data = await res.json();
  if (!res.ok || !data.idToken) {
    throw new Error(`Failed to mint emulator token for ${email}: ${JSON.stringify(data)}`);
  }
  return data.idToken;
}

describe("Stage 2: Local Firebase Emulator E2E & 50-Student Concurrency", () => {
  beforeAll(async () => {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
    process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
    process.env.FIREBASE_PROJECT_ID = DEMO_PROJECT_ID;
    process.env.CRON_SECRET = "stage2-cron-secret";

    httpServer = await startServer({ port: API_PORT, projectId: DEMO_PROJECT_ID });
    fbAdmin = await loadFirebaseAdmin();
    adminAuth = fbAdmin.getAuth();
    adminDb = fbAdmin.getFirestore();

    clientApp = initializeApp(
      { apiKey: "fake-emulator-key", projectId: DEMO_PROJECT_ID },
      "stage2-client-app",
    );
    clientAuth = getAuth(clientApp);
    clientDb = getFirestore(clientApp);
    connectAuthEmulator(clientAuth, AUTH_EMULATOR_URL, { disableWarnings: true });
    connectFirestoreEmulator(clientDb, "127.0.0.1", 8080);

    // Seed synthetic accounts
    const accounts = [
      { uid: "s1", email: "s1@student.skillnova.edu", pass: "StudentPass123!", role: "student" },
      { uid: "s2", email: "s2@student.skillnova.edu", pass: "StudentPass123!", role: "student" },
      { uid: "sub1", email: "sub1@subadmin.skillnova.edu", pass: "SubAdminPass123!", role: "sub_admin" },
      { uid: "adm1", email: "adm1@skillnova.edu", pass: "AdminPass123!", role: "admin" },
      { uid: "sup1", email: "sup1@skillnova.edu", pass: "SuperPass123!", role: "student" }, // conflicting lower claim
    ];

    for (const acc of accounts) {
      await adminAuth.createUser({
        uid: acc.uid,
        email: acc.email,
        password: acc.pass,
        emailVerified: true,
      });
      await adminAuth.setCustomUserClaims(acc.uid, { role: acc.role });
      await adminDb.collection("profiles").doc(acc.uid).set({
        id: acc.uid,
        email: acc.email,
        username: acc.uid,
        full_name: `Synthetic ${acc.uid}`,
      });
      await adminDb.collection("user_roles").doc(acc.uid).set({
        id: acc.uid,
        user_id: acc.uid,
        role: acc.role,
      });
    }

    // Super Admin precedence test: roles/sup1 == super_admin overrides lower token & user_roles
    await adminDb.collection("roles").doc("sup1").set({ role: "super_admin" });

    // Seed synthetic course, quizzes, questions, answer keys, discussion, scheduled topic
    await adminDb.collection("courses").doc("c1").set({ id: "c1", title: "Synthetic Course", is_published: true });
    await adminDb.collection("quizzes").doc("qz-active").set({ id: "qz-active", status: "active", course_id: "c1", total_marks: 10 });
    await adminDb.collection("quizzes").doc("qz-closed").set({ id: "qz-closed", status: "closed", course_id: "c1", total_marks: 10 });
    for (const qzId of ["qz-active", "qz-closed"]) {
      await adminDb.collection("quiz_questions").doc(`${qzId}-q1`).set({ quiz_id: qzId, marks: 5, order_index: 1 });
      await adminDb.collection("quiz_questions").doc(`${qzId}-q2`).set({ quiz_id: qzId, marks: 5, order_index: 2 });
      await adminDb.collection("quiz_answer_keys").doc(`${qzId}-q1`).set({ quiz_id: qzId, question_id: `${qzId}-q1`, correct_answer: "A" });
      await adminDb.collection("quiz_answer_keys").doc(`${qzId}-q2`).set({ quiz_id: qzId, question_id: `${qzId}-q2`, correct_answer: "B" });
    }
    await adminDb.collection("discussion_posts").doc("post-1").set({
      id: "post-1",
      author_id: "s1",
      title: "Q1",
      content: "Help",
      likes_count: 0,
      liked_by: [],
    });
    await adminDb.collection("topics").doc("sched-topic-1").set({
      id: "sched-topic-1",
      course_id: "c1",
      release_status: "scheduled",
      scheduled_release_at: "2020-01-01T00:00:00.000Z",
      is_published: false,
    });
  }, 30000);

  afterAll(async () => {
    if (clientApp) {
      await deleteApp(clientApp).catch(() => undefined);
    }
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(() => resolve()));
    }
  });

  it("verifies /api/health and rejects invalid/missing tokens (401)", async () => {
    const health = await fetch(`${API_BASE}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, mode: "spark-external-api" });

    const noTok = await fetch(`${API_BASE}/submitQuizAttempt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quiz_id: "qz-active", answers: {} }),
    });
    expect(noTok.status).toBe(401);

    const badTok = await fetch(`${API_BASE}/submitQuizAttempt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer invalid.jwt.token" },
      body: JSON.stringify({ quiz_id: "qz-active", answers: {} }),
    });
    expect(badTok.status).toBe(401);
  });

  it("enforces student isolation and answer-key protection via Firestore Emulator rules", async () => {
    await signInWithEmailAndPassword(clientAuth, "s1@student.skillnova.edu", "StudentPass123!");
    await expect(getDoc(doc(clientDb, "profiles", "s1"))).resolves.toBeDefined();
    await expect(getDoc(doc(clientDb, "profiles", "s2"))).rejects.toMatchObject({
      code: "permission-denied",
    });
    await expect(getDoc(doc(clientDb, "quiz_answer_keys", "qz-active-q1"))).rejects.toMatchObject({
      code: "permission-denied",
    });
  });

  it("enforces role authorization (student, sub_admin, admin, conflicting super_admin) across APIs", async () => {
    const [s1Tok, sub1Tok, adm1Tok, sup1Tok] = await Promise.all([
      mintEmulatorIdToken("s1@student.skillnova.edu", "StudentPass123!"),
      mintEmulatorIdToken("sub1@subadmin.skillnova.edu", "SubAdminPass123!"),
      mintEmulatorIdToken("adm1@skillnova.edu", "AdminPass123!"),
      mintEmulatorIdToken("sup1@skillnova.edu", "SuperPass123!"),
    ]);

    // Student blocked on createStudent & recordAuditEvent
    const sCreate = await fetch(`${API_BASE}/createStudent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s1Tok}` },
      body: JSON.stringify({ username: "x1", password: "Password123!", full_name: "X" }),
    });
    expect(sCreate.status).toBe(403);

    // Sub-admin allowed on recordAuditEvent, blocked on createStudent
    const subAudit = await fetch(`${API_BASE}/recordAuditEvent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sub1Tok}` },
      body: JSON.stringify({ action: "STAGE2_SUBADMIN_AUDIT" }),
    });
    expect(subAudit.status).toBe(200);

    const subCreate = await fetch(`${API_BASE}/createStudent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sub1Tok}` },
      body: JSON.stringify({ username: "x2", password: "Password123!", full_name: "X2" }),
    });
    expect(subCreate.status).toBe(403);

    // Admin can create, update, and delete student
    const admCreate = await fetch(`${API_BASE}/createStudent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adm1Tok}` },
      body: JSON.stringify({
        username: "managed_stu_1",
        password: "Password123!",
        full_name: "Managed One",
        course_ids: ["c1"],
      }),
    });
    expect(admCreate.status).toBe(200);
    const createdStuId = (await admCreate.json()).data.user.id;

    const admUpdate = await fetch(`${API_BASE}/updateStudent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adm1Tok}` },
      body: JSON.stringify({ student_user_id: createdStuId, full_name: "Managed Updated" }),
    });
    expect(admUpdate.status).toBe(200);

    const admDelete = await fetch(`${API_BASE}/deleteStudent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adm1Tok}` },
      body: JSON.stringify({ student_user_id: createdStuId }),
    });
    expect(admDelete.status).toBe(200);

    // Conflicting super_admin (token role: student, roles/sup1: super_admin) retains super_admin privileges
    const supCreateSub = await fetch(`${API_BASE}/createSubAdmin`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sup1Tok}` },
      body: JSON.stringify({
        username: "sub_stage2",
        password: "Password123!",
        full_name: "Sub Stage2",
        assigned_courses: ["c1"],
      }),
    });
    expect(supCreateSub.status).toBe(200);

    // Discussion like toggle
    const likeRes = await fetch(`${API_BASE}/toggleDiscussionLike`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s1Tok}` },
      body: JSON.stringify({ post_id: "post-1" }),
    });
    expect(likeRes.status).toBe(200);
    expect((await likeRes.json()).data.liked).toBe(true);

    // Scheduled release requires secret or admin
    const badCron = await fetch(`${API_BASE}/processScheduledReleases`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Cron-Secret": "wrong" },
      body: JSON.stringify({}),
    });
    expect(badCron.status).toBe(401);

    const okCron = await fetch(`${API_BASE}/processScheduledReleases`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Cron-Secret": "stage2-cron-secret" },
      body: JSON.stringify({}),
    });
    expect(okCron.status).toBe(200);
    expect((await adminDb.collection("topics").doc("sched-topic-1").get()).data().release_status).toBe("released");
  });

  it("protects active quiz answers, enforces idempotency & first-attempt lock, and survives 50 concurrent submissions", async () => {
    const s1Tok = await mintEmulatorIdToken("s1@student.skillnova.edu", "StudentPass123!");

    // Active quiz: hides correct_answer, ignores spoofed score, deduplicates retries
    const r1 = await (
      await fetch(`${API_BASE}/submitQuizAttempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s1Tok}` },
        body: JSON.stringify({
          quiz_id: "qz-active",
          answers: { "qz-active-q1": "A", "qz-active-q2": "C" },
          score: 999,
          client_submission_id: "e2e-retry-001",
        }),
      })
    ).json();
    expect(r1.data.score).toBe(5);
    expect(r1.data.is_first_attempt).toBe(true);
    expect(r1.data.breakdown[0].correct_answer).toBeUndefined();

    const r1Retry = await (
      await fetch(`${API_BASE}/submitQuizAttempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s1Tok}` },
        body: JSON.stringify({
          quiz_id: "qz-active",
          answers: { "qz-active-q1": "A", "qz-active-q2": "B" },
          client_submission_id: "e2e-retry-001",
        }),
      })
    ).json();
    expect(r1Retry.data.deduplicated).toBe(true);
    expect(r1Retry.data.attempt_id).toBe(r1.data.attempt_id);

    const r2 = await (
      await fetch(`${API_BASE}/submitQuizAttempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s1Tok}` },
        body: JSON.stringify({
          quiz_id: "qz-active",
          answers: { "qz-active-q1": "A", "qz-active-q2": "B" },
          client_submission_id: "e2e-second-002",
        }),
      })
    ).json();
    expect(r2.data.score).toBe(10);
    expect(r2.data.is_first_attempt).toBe(false);

    // 50-student simultaneous concurrency test on qz-closed
    const loadStudents = Array.from({ length: 50 }, (_, idx) => ({
      uid: `load-s-${idx + 1}`,
      email: `loads${idx + 1}@student.skillnova.edu`,
      pass: "LoadPass123!",
    }));

    await Promise.all(
      loadStudents.map(async (st) => {
        await adminAuth.createUser({ uid: st.uid, email: st.email, password: st.pass, emailVerified: true });
        await adminAuth.setCustomUserClaims(st.uid, { role: "student" });
        await adminDb.collection("profiles").doc(st.uid).set({ id: st.uid, full_name: `Load ${st.uid}` });
        await adminDb.collection("user_roles").doc(st.uid).set({ id: st.uid, user_id: st.uid, role: "student" });
      }),
    );

    const tokens = await Promise.all(loadStudents.map((st) => mintEmulatorIdToken(st.email, st.pass)));

    const concurrentResponses = await Promise.all(
      tokens.map((tok, idx) =>
        fetch(`${API_BASE}/submitQuizAttempt`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
          body: JSON.stringify({
            quiz_id: "qz-closed",
            answers: {
              "qz-closed-q1": "A",
              "qz-closed-q2": idx % 2 === 0 ? "B" : "D",
            },
            time_spent_seconds: 45 + idx,
            client_submission_id: `load-50-${idx + 1}`,
          }),
        }).then(async (res) => ({ status: res.status, body: await res.json() })),
      ),
    );

    const failedResponses = concurrentResponses.filter((r) => r.status !== 200);
    if (failedResponses.length > 0) {
      console.error("Concurrent submission failures:", JSON.stringify(failedResponses.slice(0, 3)));
    }
    expect(failedResponses).toHaveLength(0);
    expect(concurrentResponses.every((r) => r.body.data.is_first_attempt === true)).toBe(true);
    expect(concurrentResponses.filter((r) => r.body.data.score === 10)).toHaveLength(25);
    expect(concurrentResponses.filter((r) => r.body.data.score === 5)).toHaveLength(25);

    // Duplicate retry for student #1 must deduplicate
    const dupCheck = await (
      await fetch(`${API_BASE}/submitQuizAttempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens[0]}` },
        body: JSON.stringify({
          quiz_id: "qz-closed",
          answers: { "qz-closed-q1": "A", "qz-closed-q2": "B" },
          client_submission_id: "load-50-1",
        }),
      })
    ).json();
    expect(dupCheck.data.deduplicated).toBe(true);

    // Verify exact Firestore documents count for qz-closed
    const attemptsSnap = await adminDb
      .collection("quiz_attempts")
      .where("quiz_id", "==", "qz-closed")
      .get();
    expect(attemptsSnap.size).toBe(50);

    // Verify leaderboard returns all 50 ranked entries cleanly without exposing answers
    const lbRes = await fetch(`${API_BASE}/getQuizLeaderboard`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens[0]}` },
      body: JSON.stringify({ quiz_id: "qz-closed" }),
    });
    expect(lbRes.status).toBe(200);
    const lbData = (await lbRes.json()).data;
    expect(lbData).toHaveLength(50);
    expect(lbData[0].answers).toBeUndefined();
  }, 60000);
});
