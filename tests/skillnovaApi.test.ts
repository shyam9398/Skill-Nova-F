import { describe, it, expect } from "vitest";
import { createSkillNovaApi, PROTECTED_SUPER_ADMIN_UID } from "../backend/server/skillnovaApi.mjs";
import { createVercelHandler } from "../api/[action].mjs";
import { createVercelHandler as createBackendVercelHandler } from "../backend/api/[action].mjs";

function createInMemoryFirebase(seedDocs = {}, seedTokens = {}) {
  const docs = new Map(Object.entries(seedDocs));
  const tokens = new Map(Object.entries(seedTokens));
  const authUsers = new Map();

  function matchesFilter(data, filters) {
    return filters.every(([field, op, val]) => {
      if (op === "==") return data[field] === val;
      if (op === "<=") return String(data[field] || "") <= String(val);
      return false;
    });
  }

  function makeQuery(colName, filters = [], orders = [], lim = null) {
    return {
      where(field, op, val) {
        return makeQuery(colName, [...filters, [field, op, val]], orders, lim);
      },
      orderBy(field, dir = "asc") {
        return makeQuery(colName, filters, [...orders, [field, dir]], lim);
      },
      limit(n) {
        return makeQuery(colName, filters, orders, n);
      },
      async get() {
        const prefix = `${colName}/`;
        let matched = [];
        for (const [k, v] of docs.entries()) {
          if (k.startsWith(prefix) && matchesFilter(v, filters)) {
            matched.push({ id: k.slice(prefix.length), data: () => ({ ...v }), ref: db.collection(colName).doc(k.slice(prefix.length)) });
          }
        }
        if (orders.length > 0) {
          matched.sort((a, b) => {
            for (const [f, dir] of orders) {
              const av = a.data()[f];
              const bv = b.data()[f];
              if (av !== bv) {
                if (typeof av === "number" && typeof bv === "number") {
                  return dir === "desc" ? bv - av : av - bv;
                }
                return dir === "desc"
                  ? String(bv || "").localeCompare(String(av || ""))
                  : String(av || "").localeCompare(String(bv || ""));
              }
            }
            return 0;
          });
        }
        if (lim !== null) matched = matched.slice(0, lim);
        return { empty: matched.length === 0, size: matched.length, docs: matched };
      },
    };
  }

  const db = {
    collection(colName) {
      const q = makeQuery(colName);
      return {
        ...q,
        doc(id = `auto-${Math.random().toString(36).slice(2, 10)}`) {
          const fullPath = `${colName}/${id}`;
          return {
            id,
            path: fullPath,
            async get() {
              const d = docs.get(fullPath);
              return { exists: d !== undefined, id, data: () => (d ? { ...d } : undefined) };
            },
            async set(data, opts) {
              const prev = docs.get(fullPath);
              docs.set(fullPath, opts?.merge && prev ? { ...prev, ...data } : { ...data });
            },
            async update(data) {
              const prev = docs.get(fullPath) || {};
              docs.set(fullPath, { ...prev, ...data });
            },
          };
        },
        async add(data) {
          const id = `auto-${Math.random().toString(36).slice(2, 10)}`;
          docs.set(`${colName}/${id}`, { ...data });
          return { id };
        },
      };
    },
    batch() {
      const ops = [];
      return {
        set(ref, data, opts) {
          ops.push({ type: "set", ref, data, opts });
        },
        update(ref, data) {
          ops.push({ type: "update", ref, data });
        },
        delete(ref) {
          ops.push({ type: "delete", ref });
        },
        async commit() {
          for (const op of ops) {
            if (op.type === "set") {
              const prev = docs.get(op.ref.path);
              docs.set(op.ref.path, op.opts?.merge && prev ? { ...prev, ...op.data } : { ...op.data });
            } else if (op.type === "update") {
              const prev = docs.get(op.ref.path) || {};
              docs.set(op.ref.path, { ...prev, ...op.data });
            } else if (op.type === "delete") {
              docs.delete(op.ref.path);
            }
          }
        },
      };
    },
    async runTransaction(fn) {
      const txOps = [];
      const tx = {
        async get(target) {
          if (typeof target.get === "function") return target.get();
          throw new Error("Unsupported tx.get target");
        },
        set(ref, data, opts) {
          txOps.push({ type: "set", ref, data, opts });
        },
        update(ref, data) {
          txOps.push({ type: "update", ref, data });
        },
        delete(ref) {
          txOps.push({ type: "delete", ref });
        },
      };
      const result = await fn(tx);
      for (const op of txOps) {
        if (op.type === "set") {
          const prev = docs.get(op.ref.path);
          docs.set(op.ref.path, op.opts?.merge && prev ? { ...prev, ...op.data } : { ...op.data });
        } else if (op.type === "update") {
          const prev = docs.get(op.ref.path) || {};
          docs.set(op.ref.path, { ...prev, ...op.data });
        } else if (op.type === "delete") {
          docs.delete(op.ref.path);
        }
      }
      return result;
    },
    _docs: docs,
  };

  const auth = {
    async verifyIdToken(tok) {
      const decoded = tokens.get(tok);
      if (!decoded) throw new Error("Invalid token");
      return decoded;
    },
    async createUser(u) {
      const uid = `uid-${authUsers.size + 1}`;
      authUsers.set(uid, { uid, ...u });
      return { uid, ...u };
    },
    async setCustomUserClaims(uid, claims) {
      const u = authUsers.get(uid) || { uid };
      u.customClaims = claims;
      authUsers.set(uid, u);
    },
    async deleteUser(uid) {
      authUsers.delete(uid);
    },
    async updateUser(uid, updates) {
      const u = authUsers.get(uid) || { uid };
      authUsers.set(uid, { ...u, ...updates });
      return authUsers.get(uid);
    },
    async getUserByEmail(email) {
      for (const u of authUsers.values()) {
        if (u.email === email) return u;
      }
      throw new Error("auth/user-not-found");
    },
  };

  return { db, auth };
}

describe("backend/server/skillnovaApi.mjs", () => {
  it("rejects unauthenticated requests (401) and blocks student access to admin/staff endpoints (403)", async () => {
    const { db, auth } = createInMemoryFirebase(
      { "user_roles/s1": { role: "student" } },
      { "tok-s1": { uid: "s1", email: "s1@student.skillnova.edu", role: "student" } },
    );
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });

    const unauth = await api.dispatch({ method: "POST", action: "submitQuizAttempt", headers: {}, body: {} });
    expect(unauth.status).toBe(401);

    const forbiddenCreate = await api.dispatch({
      method: "POST",
      action: "createStudent",
      headers: { authorization: "Bearer tok-s1" },
      body: { username: "newguy", password: "Password123!", full_name: "New" },
    });
    expect(forbiddenCreate.status).toBe(403);

    const forbiddenAudit = await api.dispatch({
      method: "POST",
      action: "recordAuditEvent",
      headers: { authorization: "Bearer tok-s1" },
      body: { action: "FORGED" },
    });
    expect(forbiddenAudit.status).toBe(403);
  });

  it("scores quiz server-side, hides answer keys while active, enforces idempotency & first-attempt lock, and ignores client score tampering", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "user_roles/s1": { role: "student" },
        "profiles/s1": { id: "s1", full_name: "Alice" },
        "quizzes/qz1": { id: "qz1", status: "active", course_id: "c1", total_marks: 10 },
        "quiz_questions/q1": { quiz_id: "qz1", marks: 5, order_index: 1 },
        "quiz_questions/q2": { quiz_id: "qz1", marks: 5, order_index: 2 },
        "quiz_answer_keys/q1": { quiz_id: "qz1", question_id: "q1", correct_answer: "A" },
        "quiz_answer_keys/q2": { quiz_id: "qz1", question_id: "q2", correct_answer: "B" },
      },
      { "tok-s1": { uid: "s1", email: "s1@student.skillnova.edu", role: "student" } },
    );
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });

    // Attempt 1 (client tries to spoof score: 999 & uid: "other" — must be ignored!)
    const res1 = await api.dispatch({
      method: "POST",
      action: "submitQuizAttempt",
      headers: { authorization: "Bearer tok-s1" },
      body: {
        quiz_id: "qz1",
        answers: { q1: "A", q2: "C" },
        score: 999,
        student_id: "other",
        client_submission_id: "sub-id-0001",
      },
    });
    expect(res1.status).toBe(200);
    expect(res1.body.data.score).toBe(5);
    expect(res1.body.data.total_marks).toBe(10);
    expect(res1.body.data.is_first_attempt).toBe(true);
    expect(res1.body.data.student_id).toBe("s1");
    // Answer keys hidden while quiz is active
    expect(res1.body.data.breakdown[0].correct_answer).toBeUndefined();

    // Retry with same client_submission_id -> idempotent deduplicated response
    const retry = await api.dispatch({
      method: "POST",
      action: "submitQuizAttempt",
      headers: { authorization: "Bearer tok-s1" },
      body: {
        quiz_id: "qz1",
        answers: { q1: "A", q2: "B" },
        client_submission_id: "sub-id-0001",
      },
    });
    expect(retry.status).toBe(200);
    expect(retry.body.data.deduplicated).toBe(true);
    expect(retry.body.data.attempt_id).toBe(res1.body.data.attempt_id);

    // Second genuine submission -> is_first_attempt must be false
    const res2 = await api.dispatch({
      method: "POST",
      action: "submitQuizAttempt",
      headers: { authorization: "Bearer tok-s1" },
      body: {
        quiz_id: "qz1",
        answers: { q1: "A", q2: "B" },
        client_submission_id: "sub-id-0002",
      },
    });
    expect(res2.status).toBe(200);
    expect(res2.body.data.score).toBe(10);
    expect(res2.body.data.is_first_attempt).toBe(false);
  });

  it("handles 50 simultaneous student quiz submissions accurately without failing or leaking data", async () => {
    const seedDocs = {
      "quizzes/qz1": { id: "qz1", status: "closed", course_id: "c1", total_marks: 10 },
      "quiz_questions/q1": { quiz_id: "qz1", marks: 5, order_index: 1 },
      "quiz_questions/q2": { quiz_id: "qz1", marks: 5, order_index: 2 },
      "quiz_answer_keys/q1": { quiz_id: "qz1", question_id: "q1", correct_answer: "A" },
      "quiz_answer_keys/q2": { quiz_id: "qz1", question_id: "q2", correct_answer: "B" },
    };
    const seedTokens = {};
    for (let i = 1; i <= 50; i++) {
      const uid = `student-${i}`;
      seedDocs[`user_roles/${uid}`] = { role: "student" };
      seedDocs[`profiles/${uid}`] = { id: uid, full_name: `Student ${i}` };
      seedTokens[`tok-${i}`] = { uid, email: `${uid}@student.skillnova.edu`, role: "student" };
    }

    const { db, auth } = createInMemoryFirebase(seedDocs, seedTokens);
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });

    const results = await Promise.all(
      Array.from({ length: 50 }, (_, idx) => {
        const i = idx + 1;
        return api.dispatch({
          method: "POST",
          action: "submitQuizAttempt",
          headers: { authorization: `Bearer tok-${i}` },
          body: {
            quiz_id: "qz1",
            answers: { q1: "A", q2: i % 2 === 0 ? "B" : "C" },
            time_spent_seconds: 30 + i,
            client_submission_id: `concurrent-${i}`,
          },
        });
      }),
    );

    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(results.every((r) => r.body.data.is_first_attempt === true)).toBe(true);
    expect(results.filter((r) => r.body.data.score === 10)).toHaveLength(25);
    expect(results.filter((r) => r.body.data.score === 5)).toHaveLength(25);
  });

  it("allows admin to createStudent and super_admin via roles/{uid}, and authorizes cron scheduled releases", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "roles/sa1": { role: "super_admin" },
        "user_roles/sa1": { role: "student" }, // conflicting lower doc must NOT strip super_admin
        "courses/c1": { id: "c1", is_published: true },
        "topics/t1": {
          id: "t1",
          release_status: "scheduled",
          scheduled_release_at: "2020-01-01T00:00:00.000Z",
          is_published: false,
        },
      },
      { "tok-sa": { uid: "sa1", email: "skillnova09@gmail.com", role: "student" } },
    );
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: { CRON_SECRET: "cron-ok" } });

    const createRes = await api.dispatch({
      method: "POST",
      action: "createStudent",
      headers: { authorization: "Bearer tok-sa" },
      body: {
        username: "student_new",
        password: "Password123!",
        full_name: "New Student",
        course_ids: ["c1"],
      },
    });
    expect(createRes.status).toBe(200);
    expect(createRes.body.data.user.username).toBe("student_new");

    const badCron = await api.dispatch({
      method: "POST",
      action: "processScheduledReleases",
      headers: { "x-cron-secret": "wrong" },
      body: {},
    });
    expect(badCron.status).toBe(401);

    const okCron = await api.dispatch({
      method: "POST",
      action: "processScheduledReleases",
      headers: { "x-cron-secret": "cron-ok" },
      body: {},
    });
    expect(okCron.status).toBe(200);
    expect(db._docs.get("topics/t1").release_status).toBe("released");
  });

  it("supports Vercel Cron GET Bearer CRON_SECRET, blocks GET on normal actions, protects super_admin, and routes via api/[action].mjs", async () => {
    const { auth, db } = createInMemoryFirebase(
      {
        "topics/t2": {
          id: "t2",
          release_status: "scheduled",
          scheduled_release_at: "2020-01-01T00:00:00.000Z",
          is_published: false,
        },
      },
      {
        "tok-adm": { uid: "adm1", email: "adm1@skillnova.edu", role: "admin" },
      },
    );
    const api = createSkillNovaApi({
      auth,
      db,
      FieldValue: {},
      env: { CRON_SECRET: "vercel-cron-secret", ALLOWED_ORIGINS: "https://skillnova.vercel.app" },
    });

    // Normal actions reject GET (405)
    const getNormal = await api.dispatch({ method: "GET", action: "createStudent", headers: {} });
    expect(getNormal.status).toBe(405);

    // Vercel Cron GET with wrong secret rejects (401) even if admin token isn't checked
    const badCronGet = await api.dispatch({
      method: "GET",
      action: "processScheduledReleases",
      headers: { authorization: "Bearer wrong-secret" },
    });
    expect(badCronGet.status).toBe(401);

    // Vercel Cron GET with valid Authorization: Bearer <CRON_SECRET> succeeds
    const okCronGet = await api.dispatch({
      method: "GET",
      action: "processScheduledReleases",
      headers: { authorization: "Bearer vercel-cron-secret" },
    });
    expect(okCronGet.status).toBe(200);
    expect(db._docs.get("topics/t2").release_status).toBe("released");

    // Protected Super Admin cannot be deleted
    const delProtected = await api.dispatch({
      method: "POST",
      action: "deleteStudent",
      headers: { authorization: "Bearer tok-adm" },
      body: { student_user_id: PROTECTED_SUPER_ADMIN_UID },
    });
    expect(delProtected.status).toBe(400);
    expect(delProtected.body.error.code).toBe("failed-precondition");

    // Vercel catch-all handler routing + malformed JSON handling
    const vercelHandler = createVercelHandler(async () => api);
    const makeMockRes = () => {
      const out = { statusCode: 200, headers: {}, jsonBody: undefined, ended: false };
      return {
        out,
        setHeader(k, v) {
          out.headers[k] = v;
        },
        status(code) {
          out.statusCode = code;
          return this;
        },
        json(payload) {
          out.jsonBody = payload;
          return this;
        },
        end() {
          out.ended = true;
          return this;
        },
      };
    };

    const healthRes = makeMockRes();
    await vercelHandler({ method: "GET", query: { action: "health" }, headers: { origin: "https://skillnova.vercel.app" } }, healthRes);
    expect(healthRes.out.statusCode).toBe(200);
    expect(healthRes.out.jsonBody).toEqual({ ok: true, mode: "spark-external-api" });
    expect(healthRes.out.headers["Access-Control-Allow-Origin"]).toBe("https://skillnova.vercel.app");

    const badJsonRes = makeMockRes();
    await vercelHandler({ method: "POST", query: { action: "createStudent" }, headers: {}, body: "{bad-json" }, badJsonRes);
    expect(badJsonRes.out.statusCode).toBe(400);
    expect(badJsonRes.out.jsonBody.error.code).toBe("invalid-json");

    // Separate backend/api/[action].mjs adapter check
    const backendHandler = createBackendVercelHandler(async () => api);
    const backendRoot = makeMockRes();
    await backendHandler({ method: "GET", query: { action: "root" }, headers: {} }, backendRoot);
    expect(backendRoot.out.statusCode).toBe(200);
    expect(backendRoot.out.jsonBody).toEqual({
      ok: true,
      service: "Skill Nova Backend",
      health: "/api/health",
    });

    const backendHealth = makeMockRes();
    await backendHandler(
      { method: "GET", query: { action: "health" }, headers: { origin: "https://skillnova.vercel.app" } },
      backendHealth,
    );
    expect(backendHealth.out.statusCode).toBe(200);
    expect(backendHealth.out.jsonBody).toEqual({ ok: true, mode: "spark-external-api" });
    expect(backendHealth.out.headers["Access-Control-Allow-Origin"]).toBe("https://skillnova.vercel.app");

    const backendOptions = makeMockRes();
    await backendHandler(
      { method: "OPTIONS", query: { action: "createStudent" }, headers: { origin: "https://other-site.com" } },
      backendOptions,
    );
    expect(backendOptions.out.statusCode).toBe(204);
    expect(backendOptions.out.headers["Access-Control-Allow-Origin"]).toBe("https://skillnova.vercel.app");
  });

  it("getQuizStudyGuide enforces quiz/submission gating and returns question_id-matched solutions", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "quizzes/qz-active": { id: "qz-active", status: "active", course_id: "c1" },
        "quizzes/qz-closed": { id: "qz-closed", status: "closed", course_id: "c1" },
        "quizzes/qz-upcoming": { id: "qz-upcoming", status: "upcoming", course_id: "c1" },
        "quiz_questions/q1": { quiz_id: "qz-active", marks: 5, order_index: 1 },
        "quiz_questions/q2": { quiz_id: "qz-active", marks: 5, order_index: 2 },
        "quiz_questions/q3": { quiz_id: "qz-closed", marks: 5, order_index: 1 },
        "quiz_questions/q4": { quiz_id: "qz-upcoming", marks: 5, order_index: 1 },
        "quiz_answer_keys/q1": {
          quiz_id: "qz-active",
          question_id: "q1",
          correct_answer: "B",
          explanation: "Queue follows FIFO order.",
        },
        "quiz_answer_keys/q2": {
          quiz_id: "qz-active",
          question_id: "q2",
          correct_answer: "C",
          explanation: "",
        },
        "quiz_answer_keys/q3": {
          quiz_id: "qz-closed",
          question_id: "q3",
          correct_answer: "A",
          explanation: "Stack follows LIFO order.",
        },
        "quiz_answer_keys/q4": {
          quiz_id: "qz-upcoming",
          question_id: "q4",
          correct_answer: "D",
          explanation: "Secret upcoming explanation.",
        },
        "quiz_attempts/att-s1": {
          id: "att-s1",
          quiz_id: "qz-active",
          student_id: "s1",
          status: "completed",
        },
        "user_roles/s1": { role: "student" },
        "user_roles/s2": { role: "student" },
        "user_roles/adm1": { role: "admin" },
      },
      {
        "tok-s1": { uid: "s1", email: "s1@student.skillnova.edu", role: "student" },
        "tok-s2": { uid: "s2", email: "s2@student.skillnova.edu", role: "student" },
        "tok-adm": { uid: "adm1", email: "adm1@skillnova.edu", role: "admin" },
      },
    );
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });

    // Unsubmitted student s2 cannot access active quiz solutions
    const deniedActive = await api.dispatch({
      method: "POST",
      action: "getQuizStudyGuide",
      headers: { authorization: "Bearer tok-s2" },
      body: { quiz_id: "qz-active" },
    });
    expect(deniedActive.status).toBe(403);

    // Student cannot access upcoming quiz solutions
    const deniedUpcoming = await api.dispatch({
      method: "POST",
      action: "getQuizStudyGuide",
      headers: { authorization: "Bearer tok-s1" },
      body: { quiz_id: "qz-upcoming" },
    });
    expect(deniedUpcoming.status).toBe(403);

    // Submitted student s1 CAN access active quiz solutions matched by question_id
    const allowedSubmitted = await api.dispatch({
      method: "POST",
      action: "getQuizStudyGuide",
      headers: { authorization: "Bearer tok-s1" },
      body: { quiz_id: "qz-active" },
    });
    expect(allowedSubmitted.status).toBe(200);
    expect(allowedSubmitted.body.data.quiz_id).toBe("qz-active");
    expect(allowedSubmitted.body.data.solutions).toEqual([
      { question_id: "q1", correct_answer: "B", explanation: "Queue follows FIFO order." },
      { question_id: "q2", correct_answer: "C", explanation: "" },
    ]);

    // Unsubmitted student s2 CAN access closed quiz solutions
    const allowedClosed = await api.dispatch({
      method: "POST",
      action: "getQuizStudyGuide",
      headers: { authorization: "Bearer tok-s2" },
      body: { quiz_id: "qz-closed" },
    });
    expect(allowedClosed.status).toBe(200);
    expect(allowedClosed.body.data.solutions).toEqual([
      { question_id: "q3", correct_answer: "A", explanation: "Stack follows LIFO order." },
    ]);

    // Admin can access upcoming quiz solutions
    const adminUpcoming = await api.dispatch({
      method: "POST",
      action: "getQuizStudyGuide",
      headers: { authorization: "Bearer tok-adm" },
      body: { quiz_id: "qz-upcoming" },
    });
    expect(adminUpcoming.status).toBe(200);
    expect(adminUpcoming.body.data.solutions).toEqual([
      { question_id: "q4", correct_answer: "D", explanation: "Secret upcoming explanation." },
    ]);
  });

  it("getQuizStudyGuide treats schedule-expired quizzes (end_time in past) as closed while still blocking live unsubmitted quizzes", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "quizzes/qz-expired": {
          id: "qz-expired",
          status: "active",
          start_time: "2020-01-01T00:00:00Z",
          end_time: "2020-01-02T00:00:00Z",
          course_id: "c1",
        },
        "quizzes/qz-live": {
          id: "qz-live",
          status: "active",
          start_time: "2020-01-01T00:00:00Z",
          end_time: "2099-01-02T00:00:00Z",
          course_id: "c1",
        },
        "quiz_questions/q-exp": { quiz_id: "qz-expired", marks: 5, order_index: 1 },
        "quiz_questions/q-live": { quiz_id: "qz-live", marks: 5, order_index: 1 },
        "quiz_answer_keys/q-exp": {
          quiz_id: "qz-expired",
          question_id: "q-exp",
          correct_answer: "A",
          explanation: "Expired quiz explanation.",
        },
        "quiz_answer_keys/q-live": {
          quiz_id: "qz-live",
          question_id: "q-live",
          correct_answer: "B",
          explanation: "Live quiz explanation.",
        },
        "user_roles/s1": { role: "student" },
      },
      {
        "tok-s1": { uid: "s1", email: "s1@student.skillnova.edu", role: "student" },
      },
    );
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });

    const expiredRes = await api.dispatch({
      method: "POST",
      action: "getQuizStudyGuide",
      headers: { authorization: "Bearer tok-s1" },
      body: { quiz_id: "qz-expired" },
    });
    expect(expiredRes.status).toBe(200);
    expect(expiredRes.body.data.solutions).toEqual([
      { question_id: "q-exp", correct_answer: "A", explanation: "Expired quiz explanation." },
    ]);

    const liveRes = await api.dispatch({
      method: "POST",
      action: "getQuizStudyGuide",
      headers: { authorization: "Bearer tok-s1" },
      body: { quiz_id: "qz-live" },
    });
    expect(liveRes.status).toBe(403);
  });

  it("handles student access request submission without plaintext password, approval activation, and rejection", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "roles/admin1": { role: "admin" },
        "courses/c-py": { id: "c-py", title: "Python", is_published: true },
      },
      {
        "tok-admin": { uid: "admin1", email: "admin@skillnova.edu", role: "admin" },
      },
    );
    const store = db._docs;
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });

    // 1. Check username availability
    const avail1 = await api.dispatch({
      method: "POST",
      action: "checkUsernameAvailability",
      body: { username: "mohancharan27" },
    });
    expect(avail1.status).toBe(200);
    expect(avail1.body.data.available).toBe(true);

    // 2. Submit student access request (creates disabled Auth user, no plaintext password in Firestore)
    const submitRes = await api.dispatch({
      method: "POST",
      action: "submitStudentAccessRequest",
      body: {
        full_name: "Mohan Charan",
        phone: "9876543210",
        username: "mohancharan27",
        password: "Pass1234",
        payment_upi_id: "mohan@okaxis",
        payment_reference: "TXN998877",
        target_course: "Python",
        target_course_id: "c-py",
        payment_screenshot_path: "access-requests/proof.png",
        payment_screenshot_bucket: "skillnova-form-submissions",
      },
    });
    expect(submitRes.status).toBe(200);
    const reqId = submitRes.body.data.request.id;
    const savedReq = store.get(`student_access_requests/${reqId}`);
    expect(savedReq).toBeDefined();
    expect(savedReq.password).toBeUndefined();
    expect(savedReq.status).toBe("pending");

    // 3. Username is now unavailable
    const avail2 = await api.dispatch({
      method: "POST",
      action: "checkUsernameAvailability",
      body: { username: "mohancharan27" },
    });
    expect(avail2.body.data.available).toBe(false);

    // 4. Admin approves request -> creates usernames, profiles, students, course_enrollments
    const approveRes = await api.dispatch({
      method: "POST",
      action: "approveStudentAccessRequest",
      headers: { authorization: "Bearer tok-admin" },
      body: {
        request_id: reqId,
        assigned_batch: "Batch 2027",
        assigned_course_id: "c-py",
      },
    });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.username).toBe("mohancharan27");
    const uid = approveRes.body.data.uid;
    expect(store.get("usernames/mohancharan27")?.uid).toBe(uid);
    expect(store.get(`profiles/${uid}`)?.username).toBe("mohancharan27");
    expect(store.get(`students/${uid}`)?.status).toBe("active");
    expect(store.get(`course_enrollments/${uid}_c-py`)?.status).toBe("enrolled");
    expect(store.get(`student_access_requests/${reqId}`)?.status).toBe("approved");

    // 5. Submit a second request and reject it
    const submitRes2 = await api.dispatch({
      method: "POST",
      action: "submitStudentAccessRequest",
      body: {
        full_name: "Rejected User",
        phone: "9876543211",
        username: "rejecteduser1",
        password: "Pass1234",
        payment_upi_id: "rej@okaxis",
        payment_reference: "TXN000",
        target_course: "Python",
        target_course_id: "c-py",
      },
    });
    expect(submitRes2.status).toBe(200);
    const reqId2 = submitRes2.body.data.request.id;

    const rejectRes = await api.dispatch({
      method: "POST",
      action: "rejectStudentAccessRequest",
      headers: { authorization: "Bearer tok-admin" },
      body: { request_id: reqId2, reason: "Invalid screenshot" },
    });
    expect(rejectRes.status).toBe(200);
    expect(store.get(`student_access_requests/${reqId2}`)?.status).toBe("rejected");
  });

  it("syncs external opportunities as pending admin approval and deduplicates by external_id and canonical_url", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "roles/admin1": { role: "admin" },
        "opportunities/existing-1": {
          id: "existing-1",
          external_id: "remotive:101",
          canonical_url: "https://remotive.com/remote-jobs/101",
          title: "Existing Job",
          is_active: true,
        },
      },
      {
        "tok-admin": { uid: "admin1", email: "admin@skillnova.edu", role: "admin" },
      },
    );
    const store = db._docs;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url: any) => {
      const u = String(url);
      if (u.includes("remotive.com")) {
        return {
          ok: true,
          json: async () => ({
            jobs: [
              {
                id: 101,
                title: "Existing Job",
                company_name: "Acme",
                url: "https://remotive.com/remote-jobs/101?utm_source=api",
              },
              {
                id: 102,
                title: "Python Backend Intern",
                company_name: "NovaLabs",
                url: "https://remotive.com/remote-jobs/102",
                tags: ["Python", "API"],
              },
            ],
          }),
        } as any;
      }
      return {
        ok: true,
        json: async () => ({ data: [] }),
      } as any;
    };

    try {
      const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });
      const syncRes = await api.dispatch({
        method: "POST",
        action: "syncExternalOpportunities",
        headers: { authorization: "Bearer tok-admin" },
        body: {},
      });
      expect(syncRes.status).toBe(200);
      expect(syncRes.body.data.fetched).toBe(2);
      expect(syncRes.body.data.inserted).toBe(1);
      expect(syncRes.body.data.skippedDuplicates).toBe(1);

      const allOpps = Array.from(store.entries())
        .filter(([k]) => k.startsWith("opportunities/"))
        .map(([, v]) => v);
      const inserted = allOpps.find((o) => o.external_id === "remotive:102");
      expect(inserted).toBeDefined();
      expect(inserted.is_active).toBe(false);
      expect(inserted.approval_status).toBe("pending");
      expect(inserted.type).toBe("internship");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("rejects duplicate pending access requests, invalid usernames/passwords, and unauthorized/invalid tokens", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "roles/student1": { role: "student" },
        "user_roles/student1": { role: "student" },
        "courses/c-py": { id: "c-py", title: "Python", is_published: true },
      },
      {
        "tok-student": { uid: "student1", email: "s1@student.skillnova.edu", role: "student" },
      },
    );
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });

    // Invalid username with spaces
    const badUser = await api.dispatch({
      method: "POST",
      action: "submitStudentAccessRequest",
      body: {
        full_name: "Mohan Charan",
        phone: "9876543210",
        username: "Mohan Charan",
        password: "Pass1234",
        payment_upi_id: "mohan@okaxis",
        payment_reference: "TXN1",
      },
    });
    expect(badUser.status).toBe(400);

    // Invalid password length (!= 8)
    const badPass = await api.dispatch({
      method: "POST",
      action: "submitStudentAccessRequest",
      body: {
        full_name: "Mohan Charan",
        phone: "9876543210",
        username: "mohancharan27",
        password: "short",
        payment_upi_id: "mohan@okaxis",
        payment_reference: "TXN1",
      },
    });
    expect(badPass.status).toBe(400);

    // Valid first submission
    const ok1 = await api.dispatch({
      method: "POST",
      action: "submitStudentAccessRequest",
      body: {
        full_name: "Mohan Charan",
        phone: "9876543210",
        username: "mohancharan27",
        password: "Pass1234",
        payment_upi_id: "mohan@okaxis",
        payment_reference: "TXN1",
        target_course_id: "c-py",
      },
    });
    expect(ok1.status).toBe(200);
    const reqId = ok1.body.data.request.id;

    // Duplicate pending request rejected with 409
    const dupPending = await api.dispatch({
      method: "POST",
      action: "submitStudentAccessRequest",
      body: {
        full_name: "Mohan Charan",
        phone: "9876543210",
        username: "mohancharan27",
        password: "Pass1234",
        payment_upi_id: "mohan@okaxis",
        payment_reference: "TXN2",
        target_course_id: "c-py",
      },
    });
    expect(dupPending.status).toBe(409);

    // Missing / invalid / student tokens blocked from admin endpoints
    for (const action of ["approveStudentAccessRequest", "rejectStudentAccessRequest", "syncExternalOpportunities"]) {
      const noAuth = await api.dispatch({ method: "POST", action, body: { request_id: reqId } });
      expect(noAuth.status).toBe(401);

      const badTok = await api.dispatch({
        method: "POST",
        action,
        headers: { authorization: "Bearer expired-or-invalid-token" },
        body: { request_id: reqId },
      });
      expect(badTok.status).toBe(401);

      const studentTok = await api.dispatch({
        method: "POST",
        action,
        headers: { authorization: "Bearer tok-student" },
        body: { request_id: reqId },
      });
      expect(studentTok.status).toBe(403);
    }
  });

  it("handles external feed network failures and malformed responses without corrupting existing approved opportunities", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "roles/admin1": { role: "admin" },
        "opportunities/approved-1": {
          id: "approved-1",
          external_id: "arbeitnow:slug-1",
          canonical_url: "https://www.arbeitnow.com/jobs/slug-1",
          title: "Admin Curated Title",
          is_active: true,
          approval_status: "approved",
        },
      },
      {
        "tok-admin": { uid: "admin1", email: "admin@skillnova.edu", role: "admin" },
      },
    );
    const store = db._docs;
    const originalFetch = globalThis.fetch;

    // 1. Network failure on Remotive, malformed/valid mix on Arbeitnow
    globalThis.fetch = async (url: any) => {
      if (String(url).includes("remotive.com")) {
        throw new Error("Network timeout");
      }
      return {
        ok: true,
        json: async () => ({
          data: [
            { slug: "slug-1", title: "Overwritten Title", url: "https://www.arbeitnow.com/jobs/slug-1" },
            { slug: "bad-no-url", title: "Missing URL" },
            { slug: "slug-2", title: "Software Engineer", company_name: "Beta", url: "https://www.arbeitnow.com/jobs/slug-2" },
          ],
        }),
      } as any;
    };

    try {
      const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });
      const res = await api.dispatch({
        method: "POST",
        action: "syncExternalOpportunities",
        headers: { authorization: "Bearer tok-admin" },
        body: {},
      });
      expect(res.status).toBe(200);
      expect(res.body.data.inserted).toBe(1);
      expect(res.body.data.skippedDuplicates).toBe(1);

      // Existing approved opportunity is untouched
      const existing = store.get("opportunities/approved-1");
      expect(existing?.title).toBe("Admin Curated Title");
      expect(existing?.is_active).toBe(true);
      expect(existing?.approval_status).toBe("approved");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("toggles discussion likes atomically per authenticated user and rejects unauthenticated requests", async () => {
    const { db, auth } = createInMemoryFirebase(
      {
        "roles/s1": { role: "student" },
        "user_roles/s1": { role: "student" },
        "discussion_posts/post-1": {
          id: "post-1",
          author_id: "s2",
          title: "React Question",
          content: "How does useEffect work?",
          likes_count: 0,
          liked_by: [],
        },
      },
      {
        "tok-s1": { uid: "s1", email: "s1@student.skillnova.edu", role: "student" },
      },
    );
    const store = db._docs;
    const api = createSkillNovaApi({ auth, db, FieldValue: {}, env: {} });

    const unauth = await api.dispatch({
      method: "POST",
      action: "toggleDiscussionLike",
      body: { post_id: "post-1" },
    });
    expect(unauth.status).toBe(401);

    const likeRes = await api.dispatch({
      method: "POST",
      action: "toggleDiscussionLike",
      headers: { authorization: "Bearer tok-s1" },
      body: { post_id: "post-1" },
    });
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.data.liked).toBe(true);
    expect(likeRes.body.data.likes_count).toBe(1);
    expect(store.get("discussion_posts/post-1")?.liked_by).toEqual(["s1"]);

    const unlikeRes = await api.dispatch({
      method: "POST",
      action: "toggleDiscussionLike",
      headers: { authorization: "Bearer tok-s1" },
      body: { post_id: "post-1" },
    });
    expect(unlikeRes.status).toBe(200);
    expect(unlikeRes.body.data.liked).toBe(false);
    expect(unlikeRes.body.data.likes_count).toBe(0);
    expect(store.get("discussion_posts/post-1")?.liked_by).toEqual([]);
  });
});
