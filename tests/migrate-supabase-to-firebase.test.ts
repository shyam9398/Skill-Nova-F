import { describe, it, expect, vi } from "vitest";
import {
  PROTECTED_SUPER_ADMIN_UID,
  PROTECTED_SUPER_ADMIN_EMAIL,
  MAX_BATCH_OPS,
  TABLE_COLLECTION_MAP,
  STORAGE_BUCKETS,
  EXCLUDED_FORM_TABLES,
  EXCLUDED_FORM_BUCKETS,
  MIGRATION_TABLE_COLLECTION_MAP,
  MIGRATION_STORAGE_BUCKETS,
  deterministicDocId,
  normalizePhoneToE164,
  normalizeUtrId,
  validateStorageConfig,
  fetchAllSupabaseTable,
  loadFirebaseAdmin,
  runMigration,
} from "../scripts/migrate-supabase-to-firebase.mjs";

function createMockFirestore(initialDocs = {}) {
  const store = new Map(Object.entries(initialDocs));
  const committedBatches = [];

  const db = {
    collection(colName) {
      return {
        doc(id) {
          const fullPath = `${colName}/${id}`;
          return {
            path: fullPath,
            id,
            async get() {
              const data = store.get(fullPath);
              return {
                exists: data !== undefined,
                id,
                data: () => data,
              };
            },
          };
        },
      };
    },
    batch() {
      const ops = [];
      return {
        set(ref, data, opts) {
          ops.push({ path: ref.path, data, opts });
        },
        async commit() {
          committedBatches.push([...ops]);
          for (const op of ops) {
            const existing = store.get(op.path);
            store.set(op.path, op.opts?.merge && existing ? { ...existing, ...op.data } : op.data);
          }
        },
      };
    },
    _store: store,
    _committedBatches: committedBatches,
  };

  return db;
}

function createMockAuth(initialUsers = {}) {
  const users = new Map(Object.entries(initialUsers));
  const importCalls = [];
  const claimCalls = [];

  return {
    async importUsers(records, opts) {
      importCalls.push({ records, opts });
      for (const r of records) {
        users.set(r.uid, { uid: r.uid, email: r.email, customClaims: {} });
      }
      return { successCount: records.length, failureCount: 0 };
    },
    async getUser(uid) {
      const u = users.get(uid);
      if (!u) throw new Error(`User ${uid} not found`);
      return u;
    },
    async setCustomUserClaims(uid, claims) {
      claimCalls.push({ uid, claims });
      const u = users.get(uid) || { uid };
      u.customClaims = claims;
      users.set(uid, u);
    },
    _users: users,
    _importCalls: importCalls,
    _claimCalls: claimCalls,
  };
}

describe("migrate-supabase-to-firebase.mjs safety & unit tests", () => {
  it("excludes all 8 form tables, historical notifications, and 2 form buckets while keeping all 51 backup mappings and unified learning_resources", () => {
    expect(TABLE_COLLECTION_MAP).toHaveLength(51);
    expect(STORAGE_BUCKETS).toHaveLength(8);
    expect(MIGRATION_TABLE_COLLECTION_MAP).toHaveLength(42);
    expect(MIGRATION_STORAGE_BUCKETS).toHaveLength(6);
    expect(MIGRATION_TABLE_COLLECTION_MAP.some(([t]) => t === "notifications")).toBe(false);

    const formTables = [
      "forms",
      "form_admins",
      "form_sections",
      "form_questions",
      "form_responses",
      "form_response_answers",
      "form_payment_details",
      "form_file_uploads",
    ];
    for (const ft of formTables) {
      expect(EXCLUDED_FORM_TABLES.has(ft)).toBe(true);
      expect(MIGRATION_TABLE_COLLECTION_MAP.some(([t]) => t === ft)).toBe(false);
    }

    expect(EXCLUDED_FORM_BUCKETS.has("skillnova-form-submissions")).toBe(true);
    expect(EXCLUDED_FORM_BUCKETS.has("skillnova-forms-assets")).toBe(true);
    expect(MIGRATION_STORAGE_BUCKETS.some((b) => EXCLUDED_FORM_BUCKETS.has(b.name))).toBe(false);

    // Empty non-form tables and unified learning_resources remain included
    expect(MIGRATION_TABLE_COLLECTION_MAP.find(([t]) => t === "learning_resources")?.[1]).toBe(
      "learning_resources",
    );
    expect(MIGRATION_TABLE_COLLECTION_MAP.some(([t]) => t === "batches")).toBe(true);
    expect(MIGRATION_TABLE_COLLECTION_MAP.some(([t]) => t === "sub_admins")).toBe(true);
  });

  it("never migrates form tables or form storage buckets and creates no placeholder docs for empty non-form tables", async () => {
    const mockDb = createMockFirestore();
    const touchedTables = [];
    const touchedBuckets = [];

    const report = await runMigration({
      dryRun: false,
      env: { STORAGE_PROVIDER: "none" },
      fetchTableRows: async (t) => {
        touchedTables.push(t);
        if (t === "forms" || t === "form_responses") return [{ id: "should-not-migrate" }];
        if (t === "courses") return [{ id: "c-1", title: "Course 1" }];
        return []; // empty non-form tables return []
      },
      fetchAuthUsers: async () => [],
      listBucketFiles: async (b) => {
        touchedBuckets.push(b);
        return [{ bucket: b, path: "file.png" }];
      },
      fbAuth: createMockAuth(),
      fbDb: mockDb,
    });

    expect(touchedTables).not.toContain("forms");
    expect(touchedTables).not.toContain("form_responses");
    expect(touchedTables).not.toContain("form_payment_details");
    expect(touchedBuckets).not.toContain("skillnova-form-submissions");
    expect(touchedBuckets).not.toContain("skillnova-forms-assets");
    expect(mockDb._store.has("courses/c-1")).toBe(true);
    expect(mockDb._store.has("forms/should-not-migrate")).toBe(false);
    // Only 1 doc written (courses/c-1); zero placeholder docs for empty tables
    expect(mockDb._store.size).toBe(1);
    expect(report.tables.batches.sourceCount).toBe(0);
    expect(report.tables.batches.written).toBe(0);
  });

  it("resolves firebase-admin from functions/node_modules without duplicate installs", async () => {
    const mod = await loadFirebaseAdmin();
    expect(typeof mod.initializeApp).toBe("function");
    expect(typeof mod.getFirestore).toBe("function");
    expect(typeof mod.getAuth).toBe("function");
  });

  it("respects <= 400 ops per batch even with >250 profiles (520+ ops) and >250 courses", async () => {
    const profiles = Array.from({ length: 260 }, (_, i) => ({
      id: `user-${i}`,
      email: `user${i}@student.skillnova.edu`,
      username: `student_${i}`,
    }));
    const courses = Array.from({ length: 260 }, (_, i) => ({
      id: `course-${i}`,
      title: `Course ${i}`,
    }));

    const mockDb = createMockFirestore();
    const mockAuth = createMockAuth();

    const report = await runMigration({
      dryRun: false,
      env: { STORAGE_PROVIDER: "none" },
      fetchTableRows: async (t) => (t === "profiles" ? profiles : t === "courses" ? courses : []),
      fetchAuthUsers: async () => [],
      listBucketFiles: async () => [],
      fbAuth: mockAuth,
      fbDb: mockDb,
    });

    expect(report.tables.profiles.written).toBe(260);
    expect(report.tables.profiles.derivedWritten).toBe(260);
    expect(report.tables.courses.written).toBe(260);
    expect(report.expectedBatchOps).toBe(780);
    expect(mockDb._committedBatches.length).toBeGreaterThanOrEqual(2);
    for (const batchOps of mockDb._committedBatches) {
      expect(batchOps.length).toBeLessThanOrEqual(MAX_BATCH_OPS);
      expect(batchOps.length).toBeLessThan(500);
    }
  });

  it("normalizes UTR IDs consistently with functions/src/forms.ts while excluding form_payment_details from migration", async () => {
    expect(normalizeUtrId(" utr998877 ")).toBe("UTR998877");
    const mockDb = createMockFirestore();
    await runMigration({
      dryRun: false,
      env: { STORAGE_PROVIDER: "none" },
      fetchTableRows: async (t) =>
        t === "form_payment_details"
          ? [{ id: "p1", form_id: "f1", response_id: "r1", utr_number: " utr998877 " }]
          : [],
      fetchAuthUsers: async () => [],
      listBucketFiles: async () => [],
      fbAuth: createMockAuth(),
      fbDb: mockDb,
    });

    expect(mockDb._store.has("utr_registry/UTR998877")).toBe(false);
    expect(mockDb._store.has("form_payment_details/p1")).toBe(false);
  });

  it("protects Super Admin UID, email, profile, role, username, and custom claims", async () => {
    const mockDb = createMockFirestore({
      [`profiles/${PROTECTED_SUPER_ADMIN_UID}`]: {
        id: PROTECTED_SUPER_ADMIN_UID,
        email: PROTECTED_SUPER_ADMIN_EMAIL,
        username: "superboss",
        full_name: "Existing Super Admin",
      },
      [`user_roles/${PROTECTED_SUPER_ADMIN_UID}`]: {
        id: PROTECTED_SUPER_ADMIN_UID,
        user_id: PROTECTED_SUPER_ADMIN_UID,
        role: "admin",
      },
      "usernames/superboss": {
        uid: PROTECTED_SUPER_ADMIN_UID,
        username: "superboss",
        email: PROTECTED_SUPER_ADMIN_EMAIL,
      },
    });
    const mockAuth = createMockAuth({
      [PROTECTED_SUPER_ADMIN_UID]: {
        uid: PROTECTED_SUPER_ADMIN_UID,
        email: PROTECTED_SUPER_ADMIN_EMAIL,
        customClaims: { role: "admin", super_admin: true },
      },
    });

    const report = await runMigration({
      dryRun: false,
      env: { STORAGE_PROVIDER: "none" },
      fetchAuthUsers: async () => [
        { id: PROTECTED_SUPER_ADMIN_UID, email: PROTECTED_SUPER_ADMIN_EMAIL },
        { id: "old-sb-id", email: PROTECTED_SUPER_ADMIN_EMAIL },
      ],
      fetchTableRows: async (t) => {
        if (t === "profiles") {
          return [
            { id: PROTECTED_SUPER_ADMIN_UID, email: PROTECTED_SUPER_ADMIN_EMAIL, username: "oldname" },
            { id: "other-user", email: "other@skillnova.edu", username: "SuperBoss" },
          ];
        }
        if (t === "user_roles") {
          return [{ user_id: PROTECTED_SUPER_ADMIN_UID, role: "student" }];
        }
        return [];
      },
      listBucketFiles: async () => [],
      fbAuth: mockAuth,
      fbDb: mockDb,
    });

    expect(mockDb._store.get(`profiles/${PROTECTED_SUPER_ADMIN_UID}`).username).toBe("superboss");
    expect(mockDb._store.get(`user_roles/${PROTECTED_SUPER_ADMIN_UID}`).role).toBe("admin");
    expect(mockDb._store.get("usernames/superboss").uid).toBe(PROTECTED_SUPER_ADMIN_UID);
    expect(mockAuth._users.get(PROTECTED_SUPER_ADMIN_UID).customClaims).toEqual({
      role: "admin",
      super_admin: true,
    });
    expect(mockAuth._importCalls).toHaveLength(0);
    expect(report.conflicts.some((c) => c.type === "PROTECTED_SUPER_ADMIN_USERNAME_COLLISION")).toBe(
      true,
    );
  });

  it("is idempotent in skip-existing mode and never duplicates rows without id", async () => {
    const rowWithoutId = { action: "PING", created_at: "2026-12-01T00:00:00Z" };
    const expectedId = deterministicDocId("audit_logs", rowWithoutId);
    expect(expectedId).toMatch(/^audit_logs_[a-f0-9]{32}$/);

    const mockDb = createMockFirestore();
    const fetchTableRows = async (t) => (t === "audit_logs" ? [rowWithoutId] : []);

    const run1 = await runMigration({
      dryRun: false,
      env: { STORAGE_PROVIDER: "none" },
      fetchTableRows,
      fetchAuthUsers: async () => [],
      listBucketFiles: async () => [],
      fbAuth: createMockAuth(),
      fbDb: mockDb,
    });
    const run2 = await runMigration({
      dryRun: false,
      env: { STORAGE_PROVIDER: "none" },
      fetchTableRows,
      fetchAuthUsers: async () => [],
      listBucketFiles: async () => [],
      fbAuth: createMockAuth(),
      fbDb: mockDb,
    });

    expect(run1.tables.audit_logs.written).toBe(1);
    expect(run2.tables.audit_logs.written).toBe(0);
    expect(run2.tables.audit_logs.skippedExisting).toBe(1);
  });

  it("paginates deterministically across >1,000 rows and deduplicates", async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ id: `row-${i}` }));
    const page2 = [
      { id: "row-999" }, // overlap duplicate
      ...Array.from({ length: 250 }, (_, i) => ({ id: `row-${1000 + i}` })),
    ];

    const calls = [];
    const rows = await fetchAllSupabaseTable("student_activities", async (endpoint) => {
      calls.push(endpoint);
      return endpoint.includes("offset=0") ? page1 : page2;
    });

    expect(calls[0]).toContain("order=id.asc");
    expect(rows).toHaveLength(1250);
  });

  it("rejects missing/invalid storage config in execute mode and never falsely rewrites URLs", async () => {
    expect(validateStorageConfig({ STORAGE_PROVIDER: "r2" }).valid).toBe(false);
    expect(validateStorageConfig({ STORAGE_PROVIDER: "invalid_x" }).valid).toBe(false);

    await expect(
      runMigration({
        dryRun: false,
        env: { STORAGE_PROVIDER: "r2" }, // missing R2 env vars
        fetchTableRows: async () => [],
        fetchAuthUsers: async () => [],
        listBucketFiles: async () => [],
        fbAuth: createMockAuth(),
        fbDb: createMockFirestore(),
      }),
    ).rejects.toThrow(/Missing required Cloudflare R2 env vars/);

    // When storage upload succeeds & verifies, URL is rewritten cleanly
    const mockDb = createMockFirestore();
    await runMigration({
      dryRun: false,
      env: {
        SUPABASE_URL: "https://old.supabase.co",
        STORAGE_PROVIDER: "r2",
        R2_ENDPOINT: "https://r2.example.com",
        R2_BUCKET: "skillnova",
        R2_ACCESS_KEY_ID: "ak",
        R2_SECRET_ACCESS_KEY: "sk",
        R2_PUBLIC_BASE_URL: "https://cdn.skillnova.edu",
      },
      listBucketFiles: async (b) =>
        b === "course-materials" ? [{ bucket: b, path: "week1/notes.pdf", metadata: { mimetype: "application/pdf" } }] : [],
      downloadStorageFile: async () => Buffer.from("pdfdata"),
      uploadStorageFile: async ({ destObjectPath, buffer }) => ({
        publicUrl: `https://cdn.skillnova.edu/${destObjectPath}`,
        sizeBytes: buffer.length,
      }),
      fetchTableRows: async (t) =>
        t === "learning_resources"
          ? [
              {
                id: "lr-1",
                file_url: "https://old.supabase.co/storage/v1/object/public/course-materials/week1/notes.pdf",
              },
            ]
          : [],
      fetchAuthUsers: async () => [],
      fbAuth: createMockAuth(),
      fbDb: mockDb,
    });

    expect(mockDb._store.get("learning_resources/lr-1").file_url).toBe(
      "https://cdn.skillnova.edu/course-materials/week1/notes.pdf",
    );
  });

  it("validates E.164 phone numbers and reports invalid numbers without dropping Auth users", async () => {
    expect(normalizePhoneToE164("9876543210")).toEqual({ valid: true, e164: "+919876543210" });
    expect(normalizePhoneToE164("bad-phone").valid).toBe(false);

    const mockAuth = createMockAuth();
    const report = await runMigration({
      dryRun: false,
      env: { STORAGE_PROVIDER: "none" },
      fetchTableRows: async () => [],
      fetchAuthUsers: async () => [
        { id: "u1", email: "u1@student.skillnova.edu", phone: "9876543210" },
        { id: "u2", email: "u2@student.skillnova.edu", phone: "not-a-phone" },
      ],
      listBucketFiles: async () => [],
      fbAuth: mockAuth,
      fbDb: createMockFirestore(),
    });

    expect(report.auth.success).toBe(2);
    expect(report.auth.invalidPhones).toHaveLength(1);
    expect(report.auth.invalidPhones[0].uid).toBe("u2");
    expect(mockAuth._importCalls[0].records[0].phoneNumber).toBe("+919876543210");
    expect(mockAuth._importCalls[0].records[1].phoneNumber).toBeUndefined();
  });

  it("dry-run performs zero Firestore, Auth, or Storage writes", async () => {
    const mockDb = createMockFirestore();
    const mockAuth = createMockAuth();
    const uploadSpy = vi.fn();

    const report = await runMigration({
      dryRun: true,
      env: { STORAGE_PROVIDER: "r2" }, // invalid config reported without throwing or writing
      fetchTableRows: async (t) => (t === "courses" ? [{ id: "c1", title: "Course 1" }] : []),
      fetchAuthUsers: async () => [{ id: "u1", email: "u1@student.skillnova.edu" }],
      listBucketFiles: async (b) => (b === "course-materials" ? [{ bucket: b, path: "a.pdf" }] : []),
      uploadStorageFile: uploadSpy,
      fbAuth: mockAuth,
      fbDb: mockDb,
    });

    expect(report.mode).toBe("dry-run");
    expect(report.tables.courses.sourceCount).toBe(1);
    expect(report.storage.totalFiles).toBe(1);
    expect(report.expectedBatchOps).toBe(1);
    expect(mockDb._committedBatches).toHaveLength(0);
    expect(mockDb._store.size).toBe(0);
    expect(mockAuth._importCalls).toHaveLength(0);
    expect(mockAuth._claimCalls).toHaveLength(0);
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it("skips orphan Auth accounts, warns on missing student enrollment without fabricating students, omits passwords when skipPasswords=true, and deduplicates Auth/Firestore", async () => {
    const mockDb = createMockFirestore();
    const mockAuth = createMockAuth();
    mockAuth.getUsers = async () => ({
      users: [{ uid: "u-existing", email: "existing@student.skillnova.edu" }],
    });

    const report = await runMigration({
      dryRun: false,
      skipOrphanAuth: true,
      skipPasswords: true,
      env: { STORAGE_PROVIDER: "none" },
      fetchTableRows: async (t) => {
        if (t === "profiles") {
          return [
            { id: "u-active", email: "active@student.skillnova.edu", username: "active" },
            { id: "u-existing", email: "existing@student.skillnova.edu", username: "existing" },
            { id: "u-no-student", email: "nostud@student.skillnova.edu", username: "nostud" },
          ];
        }
        if (t === "user_roles") {
          return [
            { user_id: "u-active", role: "student" },
            { user_id: "u-no-student", role: "student" },
          ];
        }
        if (t === "students") {
          return [{ user_id: "u-active", status: "active" }];
        }
        if (t === "course_enrollments") {
          return [
            { id: "e1", student_id: "u-no-student", course_id: "c1" },
            { id: "e1", student_id: "u-no-student", course_id: "c1" }, // duplicate doc ID
          ];
        }
        return [];
      },
      fetchAuthUsers: async () => [
        { id: "u-orphan", email: "orphan@student.skillnova.edu", encrypted_password: "$2a$10$hash" },
        { id: "u-existing", email: "existing@student.skillnova.edu" },
        { id: "u-active", email: "active@student.skillnova.edu", encrypted_password: "$2a$10$hash" },
      ],
      listBucketFiles: async () => [],
      fbAuth: mockAuth,
      fbDb: mockDb,
    });

    expect(report.auth.skippedOrphan).toBe(1);
    expect(report.auth.skippedExisting).toBe(1);
    expect(report.auth.readyToImport).toBe(1);
    expect(mockAuth._importCalls[0].records[0].uid).toBe("u-active");
    expect(mockAuth._importCalls[0].records[0].passwordHash).toBeUndefined();
    expect(report.tables.course_enrollments.written).toBe(1);
    expect(report.tables.course_enrollments.skippedExisting).toBe(1);
    expect(mockDb._store.has("students/u-no-student")).toBe(false);
    expect(report.warnings.some((w) => w.type === "ENROLLMENT_MISSING_STUDENT_RECORD")).toBe(true);
    expect(report.conflicts.some((c) => c.type === "DUPLICATE_DOC_ID_SKIPPED")).toBe(true);
  });

  it("deterministicDocId prioritizes row.user_id over row.id for students, user_roles, sub_admins, and form_admins", () => {
    expect(deterministicDocId("students", { id: "row-uuid-1", user_id: "auth-uid-1" })).toBe("auth-uid-1");
    expect(deterministicDocId("user_roles", { id: "row-uuid-2", user_id: "auth-uid-2" })).toBe("auth-uid-2");
    expect(deterministicDocId("sub_admins", { id: "row-uuid-3", user_id: "auth-uid-3" })).toBe("auth-uid-3");
    expect(deterministicDocId("form_admins", { id: "row-uuid-4", user_id: "auth-uid-4" })).toBe("auth-uid-4");
    expect(deterministicDocId("courses", { id: "course-uuid-1", user_id: "ignored" })).toBe("course-uuid-1");
  });
});
