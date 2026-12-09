#!/usr/bin/env node
/**
 * Controlled, Idempotent Supabase -> Firebase Migration Script (skillnova-8c019)
 *
 * Spark-plan compatible:
 *  - Supports Cloudflare R2 (S3-compatible SigV4 via built-in Node crypto/fetch),
 *    custom external storage adapter, or explicit `none` mode.
 *  - Default mode: --dry-run (source reads & validation only; zero Firebase/Storage writes).
 *  - Protects Super Admin UID WrCuFWu6TDSRCzyBu7Hcw3htWwj1 (skillnova09@gmail.com).
 *  - Skip-existing conflict mode by default so newer Firebase records are never overwritten.
 *  - Strict <= 400 actual write operations per Firestore WriteBatch.
 *  - Matches `utr_registry/{NORM_UTR}` ID format used in `functions/src/forms.ts`.
 *  - Deterministic ORDER BY pagination and SHA-256 fallback document IDs.
 *  - Resolves `firebase-admin` from root or `functions/node_modules` without duplicate installs.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PROTECTED_SUPER_ADMIN_UID = "WrCuFWu6TDSRCzyBu7Hcw3htWwj1";
export const PROTECTED_SUPER_ADMIN_EMAIL = "skillnova09@gmail.com";
export const MAX_BATCH_OPS = 400;

// All 51 public Supabase tables mapped 1:1 to Firestore collections
export const TABLE_COLLECTION_MAP = [
  ["profiles", "profiles"],
  ["user_roles", "user_roles"],
  ["students", "students"],
  ["sub_admins", "sub_admins"],
  ["courses", "courses"],
  ["course_enrollments", "course_enrollments"],
  ["modules", "modules"],
  ["sub_modules", "sub_modules"],
  ["topics", "topics"],
  ["learning_resources", "learning_resources"],
  ["presentations", "presentations"],
  ["presentation_slide_allocations", "presentation_slide_allocations"],
  ["pdf_page_allocations", "pdf_page_allocations"],
  ["flashcards", "flashcards"],
  ["interview_questions", "interview_questions"],
  ["quizzes", "quizzes"],
  ["quiz_questions", "quiz_questions"],
  ["quiz_answer_keys", "quiz_answer_keys"],
  ["quiz_attempts", "quiz_attempts"],
  ["student_progress", "student_progress"],
  ["student_activities", "student_activities"],
  ["student_saved_codes", "student_saved_codes"],
  ["practical_submissions", "practical_submissions"],
  ["discussion_posts", "discussion_posts"],
  ["discussion_replies", "discussion_replies"],
  ["discussion_likes", "discussion_likes"],
  ["mentor_requests", "mentor_requests"],
  ["mentor_request_replies", "mentor_request_replies"],
  ["saturday_special", "saturday_special"],
  ["saturday_special_resources", "saturday_special_resources"],
  ["opportunities", "opportunities"],
  ["announcements", "announcements"],
  ["notifications", "notifications"],
  ["homepage_settings", "homepage_settings"],
  ["homepage_courses", "homepage_courses"],
  ["projects", "projects"],
  ["student_access_requests", "student_access_requests"],
  ["audit_logs", "audit_logs"],
  ["batches", "batches"],
  ["resource_views", "resource_views"],
  ["student_access_request_events", "student_access_request_events"],
  ["ai_generation_jobs", "ai_generation_jobs"],
  ["generated_summaries", "generated_summaries"],
  // 8 Forms subsystem tables
  ["forms", "forms"],
  ["form_admins", "form_admins"],
  ["form_sections", "form_sections"],
  ["form_questions", "form_questions"],
  ["form_responses", "form_responses"],
  ["form_response_answers", "form_response_answers"],
  ["form_payment_details", "form_payment_details"],
  ["form_file_uploads", "form_file_uploads"],
];

export const TABLE_ORDER_BY = {
  quiz_answer_keys: "question_id.asc",
  user_roles: "user_id.asc",
  students: "user_id.asc",
  sub_admins: "user_id.asc",
  form_admins: "user_id.asc",
};

export const STORAGE_BUCKETS = [
  { name: "course-materials", isPublic: false },
  { name: "course-roadmaps", isPublic: true },
  { name: "saturday-special-materials", isPublic: false },
  { name: "project-showcase", isPublic: true },
  { name: "user-avatars", isPublic: true },
  { name: "ai-docs", isPublic: false },
  { name: "skillnova-form-submissions", isPublic: false },
  { name: "skillnova-forms-assets", isPublic: true },
];

// Form subsystem belongs to another website — excluded from Firebase migration
// while kept in TABLE_COLLECTION_MAP / STORAGE_BUCKETS for full Supabase backup parity.
export const EXCLUDED_FORM_TABLES = new Set([
  "forms",
  "form_admins",
  "form_sections",
  "form_questions",
  "form_responses",
  "form_response_answers",
  "form_payment_details",
  "form_file_uploads",
]);

export const DEFAULT_BACKUP_DIR = "supabase/backups/full_export_2026-12-09T10-21-14-684Z";

export const EXCLUDED_FORM_BUCKETS = new Set([
  "skillnova-form-submissions",
  "skillnova-forms-assets",
]);

export const EXCLUDED_NOTIFICATION_TABLES = new Set(["notifications"]);

export const MIGRATION_TABLE_COLLECTION_MAP = TABLE_COLLECTION_MAP.filter(
  ([tableName]) => !EXCLUDED_FORM_TABLES.has(tableName) && !EXCLUDED_NOTIFICATION_TABLES.has(tableName),
);

export const MIGRATION_STORAGE_BUCKETS = STORAGE_BUCKETS.filter(
  (b) => !EXCLUDED_FORM_BUCKETS.has(b.name),
);

export async function withRetry(fn, { retries = 3, baseDelayMs = 200 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === retries) break;
      const delay = baseDelayMs * 2 ** attempt;
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

export function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
}

export function deterministicDocId(table, row) {
  if (["user_roles", "students", "sub_admins", "form_admins"].includes(table) && row?.user_id) {
    return String(row.user_id);
  }
  if (row?.id) return String(row.id);
  if (table === "course_enrollments" && row?.student_id && row?.course_id) {
    return `${row.student_id}_${row.course_id}`;
  }
  if (table === "student_progress" && row?.student_id && row?.course_id) {
    return `${row.student_id}_${row.course_id}`;
  }
  if (table === "discussion_likes" && row?.post_id && row?.user_id) {
    return `${row.post_id}_${row.user_id}`;
  }
  if (table === "quiz_answer_keys" && row?.question_id) {
    return String(row.question_id);
  }
  // Deterministic SHA-256 fallback so retries never create duplicate docs
  const hash = crypto
    .createHash("sha256")
    .update(`${table}:${stableStringify(row || {})}`)
    .digest("hex")
    .slice(0, 32);
  return `${table}_${hash}`;
}

export function normalizeUtrId(utrNumber) {
  return String(utrNumber ?? "").trim().toUpperCase();
}

export function normalizePhoneToE164(rawPhone, defaultCountryCode = "+91") {
  if (rawPhone === null || rawPhone === undefined) return { valid: true, e164: undefined };
  const raw = String(rawPhone).trim();
  if (!raw) return { valid: true, e164: undefined };

  const cleaned = raw.replace(/[\s\-().]/g, "");
  if (/^\+[1-9]\d{6,14}$/.test(cleaned)) {
    return { valid: true, e164: cleaned };
  }
  if (/^[6-9]\d{9}$/.test(cleaned) && defaultCountryCode === "+91") {
    return { valid: true, e164: `+91${cleaned}` };
  }
  if (/^0[6-9]\d{9}$/.test(cleaned) && defaultCountryCode === "+91") {
    return { valid: true, e164: `+91${cleaned.slice(1)}` };
  }
  return {
    valid: false,
    e164: undefined,
    reason: `Invalid phone number format "${raw}" (expected E.164 such as +919876543210).`,
  };
}

export function isProtectedSuperAdminRecord(tableName, docId, row) {
  if (docId === PROTECTED_SUPER_ADMIN_UID) return true;
  if (row?.uid === PROTECTED_SUPER_ADMIN_UID || row?.user_id === PROTECTED_SUPER_ADMIN_UID) {
    return true;
  }
  const email = String(row?.email || "").trim().toLowerCase();
  if (email && email === PROTECTED_SUPER_ADMIN_EMAIL) {
    if (["profiles", "user_roles", "roles", "admins", "students", "sub_admins"].includes(tableName)) {
      return true;
    }
  }
  return false;
}

export function rewriteSupabaseUrlsInValue(value, urlMap) {
  if (typeof value === "string") {
    if (urlMap.has(value)) {
      return urlMap.get(value);
    }
    const match = value.match(
      /^https?:\/\/[^/]+\/storage\/v1\/object\/(?:public|authenticated|sign)\/([^/?#]+)\/([^?#]+)(?:\?.*)?$/i,
    );
    if (match) {
      let decodedPath = match[2];
      try {
        decodedPath = decodeURIComponent(match[2]);
      } catch {
        // keep raw if malformed encoding
      }
      const key = `${match[1]}/${decodedPath}`;
      if (urlMap.has(key)) {
        return urlMap.get(key);
      }
    }
    let updated = value;
    for (const [srcPrefix, destUrl] of urlMap.entries()) {
      if (srcPrefix.startsWith("http") && updated.includes(srcPrefix)) {
        updated = updated.split(srcPrefix).join(destUrl);
      }
    }
    return updated;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteSupabaseUrlsInValue(item, urlMap));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = rewriteSupabaseUrlsInValue(v, urlMap);
    }
    return out;
  }
  return value;
}

/**
 * Tracks exact Firestore WriteBatch operation count and commits safely at <= MAX_BATCH_OPS (400).
 */
export class BatchAccumulator {
  constructor(fbDb, { maxOps = MAX_BATCH_OPS, dryRun = false } = {}) {
    this.fbDb = fbDb;
    this.maxOps = maxOps;
    this.dryRun = dryRun;
    this.batch = dryRun ? null : fbDb.batch();
    this.opCount = 0;
    this.totalOps = 0;
    this.batchesCommitted = 0;
  }

  async addSet(ref, data, options = { merge: true }) {
    this.totalOps += 1;
    if (this.dryRun) return;
    this.batch.set(ref, data, options);
    this.opCount += 1;
    if (this.opCount >= this.maxOps) {
      await this.flush();
    }
  }

  async flush() {
    if (this.dryRun || this.opCount === 0) return;
    const currentBatch = this.batch;
    await withRetry(() => currentBatch.commit());
    this.batchesCommitted += 1;
    this.batch = this.fbDb.batch();
    this.opCount = 0;
  }
}

/**
 * Resolves `firebase-admin/*` from root node_modules or `functions/node_modules`
 * without requiring duplicate installation.
 */
export async function loadFirebaseAdmin() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), "package.json"),
    path.resolve(__dirname, "../package.json"),
    path.resolve(__dirname, "../functions/package.json"),
  ];

  for (const pkgJson of candidates) {
    if (!fs.existsSync(pkgJson)) continue;
    try {
      const req = createRequire(pkgJson);
      const appPath = req.resolve("firebase-admin/app");
      const authPath = req.resolve("firebase-admin/auth");
      const fsPath = req.resolve("firebase-admin/firestore");
      const stPath = req.resolve("firebase-admin/storage");
      const [appMod, authMod, fsMod, stMod] = await Promise.all([
        import(pathToFileURL(appPath).href),
        import(pathToFileURL(authPath).href),
        import(pathToFileURL(fsPath).href),
        import(pathToFileURL(stPath).href),
      ]);
      return { ...appMod, ...authMod, ...fsMod, ...stMod };
    } catch {
      // try next candidate
    }
  }
  throw new Error(
    "Could not resolve firebase-admin. Run from repo root (with functions/node_modules installed) or install firebase-admin.",
  );
}

/**
 * Spark-compatible External Storage Adapter (Cloudflare R2 S3-compatible SigV4, Firebase, or None).
 */
export function validateStorageConfig(env = process.env) {
  const provider = (env.STORAGE_PROVIDER || "none").trim().toLowerCase();
  if (provider === "none") {
    return { valid: true, provider: "none", reason: "Storage migration explicitly disabled (STORAGE_PROVIDER=none)." };
  }
  if (provider === "r2") {
    const missing = ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_PUBLIC_BASE_URL"]
      .filter((k) => !env[k]);
    if (missing.length > 0) {
      return {
        valid: false,
        provider: "r2",
        reason: `Missing required Cloudflare R2 env vars: ${missing.join(", ")}`,
      };
    }
    return { valid: true, provider: "r2" };
  }
  if (provider === "firebase") {
    if (!env.FIREBASE_STORAGE_BUCKET && !env.FIREBASE_PROJECT_ID) {
      return { valid: false, provider: "firebase", reason: "Missing FIREBASE_STORAGE_BUCKET." };
    }
    return { valid: true, provider: "firebase" };
  }
  return {
    valid: false,
    provider,
    reason: `Unsupported STORAGE_PROVIDER="${provider}". Expected "r2", "firebase", or "none".`,
  };
}

function hmacSha256(key, data) {
  return crypto.createHmac("sha256", key).update(data).digest();
}

export async function uploadToR2({ endpoint, bucket, accessKeyId, secretAccessKey, publicBaseUrl, objectKey, body, contentType }) {
  const cleanEndpoint = endpoint.replace(/\/+$/, "");
  const cleanBase = publicBaseUrl.replace(/\/+$/, "");
  const url = new URL(`${cleanEndpoint}/${bucket}/${objectKey.split("/").map(encodeURIComponent).join("/")}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";
  const payloadHash = crypto.createHash("sha256").update(body).digest("hex");

  const canonicalHeaders = `host:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = `PUT\n${url.pathname}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${crypto
    .createHash("sha256")
    .update(canonicalRequest)
    .digest("hex")}`;

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const putRes = await withRetry(() =>
    fetch(url.toString(), {
      method: "PUT",
      headers: {
        "Content-Type": contentType || "application/octet-stream",
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
        Authorization: authorization,
      },
      body,
    }),
  );

  if (!putRes.ok) {
    throw new Error(`R2 upload failed HTTP ${putRes.status}: ${await putRes.text()}`);
  }

  const publicUrl = `${cleanBase}/${objectKey.split("/").map(encodeURIComponent).join("/")}`;
  return { publicUrl, sizeBytes: body.length };
}

export async function fetchAllSupabaseTable(table, fetchRestFn) {
  const rows = [];
  const seenIds = new Set();
  const pageSize = 1000;
  let offset = 0;
  const orderBy = TABLE_ORDER_BY[table] || "id.asc";

  while (true) {
    let chunk;
    try {
      chunk = await withRetry(() =>
        fetchRestFn(`${table}?select=*&order=${orderBy}&limit=${pageSize}&offset=${offset}`),
      );
    } catch (err) {
      if (String(err?.message || "").includes("400") && orderBy !== "created_at.asc") {
        chunk = await withRetry(() =>
          fetchRestFn(`${table}?select=*&limit=${pageSize}&offset=${offset}`),
        );
      } else {
        throw err;
      }
    }
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    for (const row of chunk) {
      const dedupeKey = deterministicDocId(table, row);
      if (!seenIds.has(dedupeKey)) {
        seenIds.add(dedupeKey);
        rows.push(row);
      }
    }
    if (chunk.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

export async function fetchAllSupabaseAuthUsers(supabaseUrl, serviceKey) {
  const users = [];
  let page = 1;
  const perPage = 100;
  while (true) {
    const res = await withRetry(() =>
      fetch(`${supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=${perPage}`, {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
      }),
    );
    if (!res.ok) {
      throw new Error(`Supabase Auth Admin API failed (${res.status}): ${await res.text()}`);
    }
    const payload = await res.json();
    const list = payload.users || [];
    users.push(...list);
    if (list.length < perPage) break;
    page += 1;
  }
  return users;
}

export async function listBucketObjectsRecursive(bucket, supabaseUrl, serviceKey, prefix = "") {
  const files = [];
  let offset = 0;
  const limit = 1000;

  while (true) {
    const res = await withRetry(() =>
      fetch(`${supabaseUrl}/storage/v1/object/list/${bucket}`, {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prefix,
          limit,
          offset,
          sortBy: { column: "name", order: "asc" },
        }),
      }),
    );

    if (!res.ok) {
      throw new Error(`Storage list ${bucket}/${prefix} failed (${res.status}): ${await res.text()}`);
    }

    const entries = await res.json();
    if (!Array.isArray(entries) || entries.length === 0) break;

    for (const entry of entries) {
      if (!entry?.name || entry.name === ".emptyFolderPlaceholder") continue;
      const fullPath = prefix ? `${prefix.replace(/\/+$/, "")}/${entry.name}` : entry.name;
      if (entry.id === null) {
        const nested = await listBucketObjectsRecursive(bucket, supabaseUrl, serviceKey, fullPath);
        files.push(...nested);
      } else {
        files.push({
          bucket,
          path: fullPath,
          id: entry.id,
          metadata: entry.metadata || {},
          updated_at: entry.updated_at || null,
          created_at: entry.created_at || null,
        });
      }
    }

    if (entries.length < limit) break;
    offset += limit;
  }

  return files;
}

/**
 * Core migration orchestrator (dependency-injectable for unit testing).
 */
export async function runMigration({
  dryRun = true,
  conflictMode = "skip-existing",
  skipOrphanAuth = true,
  skipPasswords = false,
  env = process.env,
  fetchTableRows,
  fetchAuthUsers,
  listBucketFiles,
  downloadStorageFile,
  uploadStorageFile,
  fbAuth,
  fbDb,
  logger = console,
} = {}) {
  const firebaseProjectId = env.FIREBASE_PROJECT_ID || "skillnova-8c019";
  const storageCheck = validateStorageConfig(env);

  const report = {
    startedAt: new Date().toISOString(),
    mode: dryRun ? "dry-run" : "execute",
    conflictMode,
    firebaseProjectId,
    storageProvider: storageCheck.provider,
    storageConfigValid: storageCheck.valid,
    storageConfigReason: storageCheck.reason || null,
    auth: {
      total: 0,
      readyToImport: 0,
      success: 0,
      skippedProtected: 0,
      skippedOrphan: 0,
      skippedExisting: 0,
      failed: 0,
      invalidPhones: [],
    },
    tables: {},
    storage: { totalFiles: 0, uploaded: 0, skippedExisting: 0, failed: 0, files: [] },
    conflicts: [],
    warnings: [],
    excludedTables: [...EXCLUDED_FORM_TABLES, ...EXCLUDED_NOTIFICATION_TABLES],
    excludedBuckets: Array.from(EXCLUDED_FORM_BUCKETS),
    expectedBatchOps: 0,
  };

  if (!storageCheck.valid) {
    report.conflicts.push({ type: "STORAGE_CONFIG_INVALID", reason: storageCheck.reason });
    if (!dryRun) {
      throw new Error(`Aborting migration: ${storageCheck.reason}`);
    }
  }

  // 1. Storage discovery & transfer (before Firestore so urlMap is populated only for verified files)
  const urlMap = new Map();
  const supabaseUrl = (env.SUPABASE_URL || "").replace(/\/+$/, "");

  for (const bucketInfo of MIGRATION_STORAGE_BUCKETS) {
    const bucket = bucketInfo.name;
    try {
      const files = await listBucketFiles(bucket);
      report.storage.totalFiles += files.length;

      for (const fileObj of files) {
        const destObjectPath = `${bucket}/${fileObj.path}`;
        const publicSupabaseUrl = `${supabaseUrl}/storage/v1/object/public/${bucket}/${fileObj.path}`;
        const authSupabaseUrl = `${supabaseUrl}/storage/v1/object/authenticated/${bucket}/${fileObj.path}`;

        if (dryRun || storageCheck.provider === "none") {
          report.storage.files.push({
            source: destObjectPath,
            destination: destObjectPath,
            status: dryRun ? "dry-run" : "skipped-storage-none",
          });
          continue;
        }

        try {
          const buf = await downloadStorageFile(bucket, fileObj.path);
          const { publicUrl, sizeBytes } = await uploadStorageFile({
            bucket,
            path: fileObj.path,
            destObjectPath,
            buffer: buf,
            contentType: fileObj.metadata?.mimetype || "application/octet-stream",
            metadata: fileObj.metadata || {},
          });
          if (!publicUrl || sizeBytes !== buf.length) {
            throw new Error(`Storage verification failed for ${destObjectPath}`);
          }
          urlMap.set(destObjectPath, publicUrl);
          if (supabaseUrl) {
            urlMap.set(publicSupabaseUrl, publicUrl);
            urlMap.set(authSupabaseUrl, publicUrl);
          }
          report.storage.uploaded += 1;
          report.storage.files.push({
            source: destObjectPath,
            destination: destObjectPath,
            sizeBytes,
            status: "uploaded-verified",
          });
        } catch (fileErr) {
          report.storage.failed += 1;
          report.storage.files.push({
            source: destObjectPath,
            destination: destObjectPath,
            status: "failed",
            error: fileErr.message,
          });
        }
      }
    } catch (err) {
      report.storage.failed += 1;
      report.conflicts.push({ type: "STORAGE_LIST_ERROR", bucket, error: err.message });
    }
  }

  // Fail closed if any storage file failed during execute so broken URLs are not left behind
  if (!dryRun && report.storage.failed > 0 && storageCheck.provider !== "none") {
    throw new Error(`Aborting Firestore writes: ${report.storage.failed} storage file(s) failed verification.`);
  }

  // Preload identity tables so orphan Auth accounts and missing student references can be checked safely
  const preloadedTables = new Map();
  for (const idTable of ["profiles", "user_roles", "students"]) {
    try {
      const rows = await fetchTableRows(idTable);
      preloadedTables.set(idTable, Array.isArray(rows) ? rows : []);
    } catch {
      preloadedTables.set(idTable, []);
    }
  }
  const knownIdentityUids = new Set([
    ...(preloadedTables.get("profiles") || []).map((r) => r.id).filter(Boolean),
    ...(preloadedTables.get("user_roles") || []).map((r) => r.user_id).filter(Boolean),
    ...(preloadedTables.get("students") || []).map((r) => r.user_id).filter(Boolean),
  ]);
  const knownStudentUids = new Set(
    (preloadedTables.get("students") || []).map((r) => r.user_id).filter(Boolean),
  );

  // 2. Auth Users Validation & Import (protect Super Admin + skip orphan Auth + prevent duplicates)
  const authUsers = await fetchAuthUsers();
  report.auth.total = authUsers.length;
  const importRecords = [];
  const seenAuthUids = new Set();
  const seenAuthEmails = new Set();

  for (const u of authUsers) {
    if (!u.email) continue;
    const lowerEmail = String(u.email).trim().toLowerCase();
    if (isProtectedSuperAdminRecord("profiles", u.id, { email: u.email, uid: u.id })) {
      report.auth.skippedProtected += 1;
      report.conflicts.push({
        type: "PROTECTED_SUPER_ADMIN_AUTH_SKIPPED",
        uid: u.id,
        email: u.email,
      });
      continue;
    }

    if (skipOrphanAuth && knownIdentityUids.size > 0 && !knownIdentityUids.has(u.id)) {
      report.auth.skippedOrphan += 1;
      report.warnings.push({
        type: "ORPHAN_AUTH_SKIPPED",
        reason: "No profiles, user_roles, or students record found.",
      });
      continue;
    }

    if (seenAuthUids.has(u.id) || seenAuthEmails.has(lowerEmail)) {
      report.auth.skippedExisting += 1;
      report.conflicts.push({ type: "DUPLICATE_SOURCE_AUTH_SKIPPED", uid: u.id });
      continue;
    }
    seenAuthUids.add(u.id);
    seenAuthEmails.add(lowerEmail);

    const phoneCheck = normalizePhoneToE164(u.phone);
    if (!phoneCheck.valid) {
      report.auth.invalidPhones.push({ uid: u.id, email: u.email, reason: phoneCheck.reason });
    }

    importRecords.push({
      uid: u.id,
      email: u.email,
      emailVerified: Boolean(u.email_confirmed_at),
      displayName: u.user_metadata?.full_name || u.email.split("@")[0],
      ...(phoneCheck.valid && phoneCheck.e164 ? { phoneNumber: phoneCheck.e164 } : {}),
      ...(!skipPasswords && u.encrypted_password
        ? { passwordHash: Buffer.from(String(u.encrypted_password), "utf8") }
        : {}),
    });
  }

  let filteredImportRecords = importRecords;
  if (fbAuth && typeof fbAuth.getUsers === "function" && importRecords.length > 0) {
    const existingUids = new Set();
    const existingEmails = new Set();
    for (let i = 0; i < importRecords.length; i += 100) {
      const chunk = importRecords.slice(i, i + 100);
      const identifiers = [
        ...chunk.map((r) => ({ uid: r.uid })),
        ...chunk.map((r) => ({ email: r.email })),
      ];
      try {
        const lookup = await fbAuth.getUsers(identifiers);
        for (const existing of lookup.users || []) {
          if (existing.uid) existingUids.add(existing.uid);
          if (existing.email) existingEmails.add(String(existing.email).toLowerCase());
        }
      } catch {
        // ignore if mock/unsupported
      }
    }
    filteredImportRecords = importRecords.filter((r) => {
      if (existingUids.has(r.uid) || existingEmails.has(String(r.email).toLowerCase())) {
        report.auth.skippedExisting += 1;
        report.conflicts.push({ type: "EXISTING_AUTH_USER_SKIPPED", uid: r.uid });
        return false;
      }
      return true;
    });
  }

  report.auth.readyToImport = filteredImportRecords.length;

  if (!dryRun && fbAuth && filteredImportRecords.length > 0) {
    for (let i = 0; i < filteredImportRecords.length; i += 1000) {
      const slice = filteredImportRecords.slice(i, i + 1000);
      const res = await withRetry(() =>
        fbAuth.importUsers(
          slice,
          skipPasswords ? undefined : { hash: { algorithm: "BCRYPT" } },
        ),
      );
      report.auth.success += res.successCount;
      report.auth.failed += res.failureCount;
    }
  }

  // Read existing Super Admin username so no Supabase profile overwrites `usernames/{superAdminUname}`
  let protectedSuperAdminUsernameLower = "";
  if (fbDb) {
    try {
      const saProf = await fbDb.collection("profiles").doc(PROTECTED_SUPER_ADMIN_UID).get();
      if (saProf.exists && saProf.data()?.username) {
        protectedSuperAdminUsernameLower = String(saProf.data().username).trim().toLowerCase();
      }
    } catch {
      // ignore if mock/read unavailable
    }
  }

  // 3. Firestore Tables Migration (BatchAccumulator <= 400 ops, skip-existing, UTR registry match)
  const accumulator = new BatchAccumulator(fbDb, { maxOps: MAX_BATCH_OPS, dryRun });
  const rolesByUid = new Map();
  const subAdminCoursesByUid = new Map();

  for (const [tableName, collectionName] of MIGRATION_TABLE_COLLECTION_MAP) {
    try {
      const rows = preloadedTables.has(tableName)
        ? preloadedTables.get(tableName)
        : await fetchTableRows(tableName);
      const tableStats = {
        collection: collectionName,
        sourceCount: rows.length,
        written: 0,
        skippedExisting: 0,
        skippedProtected: 0,
        derivedWritten: 0,
      };
      report.tables[tableName] = tableStats;
      const seenCollectionDocIds = new Set();

      if (tableName === "user_roles") {
        for (const r of rows) {
          if (r.user_id && r.role) rolesByUid.set(r.user_id, r.role);
        }
      }
      if (tableName === "sub_admins") {
        for (const sa of rows) {
          if (sa.user_id && Array.isArray(sa.assigned_courses)) {
            subAdminCoursesByUid.set(sa.user_id, sa.assigned_courses);
          }
        }
      }

      for (const rawRow of rows) {
        const row = rewriteSupabaseUrlsInValue(rawRow, urlMap);
        const docId = deterministicDocId(tableName, row);
        if (seenCollectionDocIds.has(docId)) {
          tableStats.skippedExisting += 1;
          report.conflicts.push({ type: "DUPLICATE_DOC_ID_SKIPPED", table: tableName, docId });
          continue;
        }
        seenCollectionDocIds.add(docId);

        if (
          tableName === "course_enrollments" &&
          knownStudentUids.size > 0 &&
          row.student_id &&
          !knownStudentUids.has(row.student_id)
        ) {
          report.warnings.push({
            type: "ENROLLMENT_MISSING_STUDENT_RECORD",
            courseId: row.course_id || null,
            note: "Enrollment preserved without fabricating a students document.",
          });
        }

        if (isProtectedSuperAdminRecord(tableName, docId, row)) {
          tableStats.skippedProtected += 1;
          report.conflicts.push({
            type: "PROTECTED_SUPER_ADMIN_DOC_SKIPPED",
            table: tableName,
            docId,
          });
          continue;
        }

        const ref = fbDb ? fbDb.collection(collectionName).doc(docId) : { path: `${collectionName}/${docId}` };

        let shouldWrite = true;
        if (fbDb && typeof fbDb.collection === "function") {
          const existingSnap = await ref.get();
          if (existingSnap?.exists) {
            if (conflictMode === "skip-existing") {
              shouldWrite = false;
              tableStats.skippedExisting += 1;
            } else if (conflictMode === "merge-if-newer") {
              const existingUpdated = String(existingSnap.data()?.updated_at || "");
              const incomingUpdated = String(row.updated_at || "");
              if (!incomingUpdated || (existingUpdated && incomingUpdated <= existingUpdated)) {
                shouldWrite = false;
                tableStats.skippedExisting += 1;
              }
            }
          }
        }

        if (shouldWrite) {
          await accumulator.addSet(ref, row, { merge: true });
          tableStats.written += 1;
        }

        // Derived `usernames/{lower}` reservation
        if (tableName === "profiles" && row.username) {
          const uname = String(row.username).trim().toLowerCase();
          if (uname) {
            if (protectedSuperAdminUsernameLower && uname === protectedSuperAdminUsernameLower) {
              report.conflicts.push({
                type: "PROTECTED_SUPER_ADMIN_USERNAME_COLLISION",
                username: uname,
                conflictingUid: row.id,
              });
            } else {
              const unameRef = fbDb
                ? fbDb.collection("usernames").doc(uname)
                : { path: `usernames/${uname}` };
              const existingUname = fbDb ? await unameRef.get() : null;
              if (existingUname?.exists && existingUname.data()?.uid !== row.id) {
                report.conflicts.push({
                  type: "USERNAME_RESERVATION_CONFLICT",
                  username: uname,
                  existingUid: existingUname.data()?.uid,
                  incomingUid: row.id,
                });
              } else if (!existingUname?.exists || conflictMode !== "skip-existing") {
                await accumulator.addSet(
                  unameRef,
                  { uid: row.id, username: row.username, email: row.email || "" },
                  { merge: true },
                );
                tableStats.derivedWritten += 1;
              }
            }
          }
        }

        // Derived `utr_registry/{NORM_UTR}` matching `functions/src/forms.ts`
        if (tableName === "form_payment_details" && row.utr_number) {
          const normUtr = normalizeUtrId(row.utr_number);
          if (normUtr) {
            const utrRef = fbDb
              ? fbDb.collection("utr_registry").doc(normUtr)
              : { path: `utr_registry/${normUtr}` };
            const existingUtr = fbDb ? await utrRef.get() : null;
            if (!existingUtr?.exists || conflictMode !== "skip-existing") {
              await accumulator.addSet(
                utrRef,
                {
                  form_id: row.form_id || null,
                  utr_number: normUtr,
                  response_id: row.response_id || null,
                },
                { merge: true },
              );
              tableStats.derivedWritten += 1;
            }
          }
        }
      }
    } catch (err) {
      report.tables[tableName] = { collection: collectionName, error: err.message };
      logger.error(`[Table ERROR] ${tableName}:`, err.message);
    }
  }

  await accumulator.flush();
  report.expectedBatchOps = accumulator.totalOps;
  report.batchesCommitted = accumulator.batchesCommitted;

  // 4. Preserve existing custom claims while syncing roles (never touch Super Admin)
  if (!dryRun && fbAuth) {
    for (const [uid, role] of rolesByUid.entries()) {
      if (uid === PROTECTED_SUPER_ADMIN_UID) continue;
      try {
        const userRec = await fbAuth.getUser(uid);
        const existingClaims = { ...(userRec.customClaims || {}) };
        const nextClaims = {
          ...existingClaims,
          role: existingClaims.super_admin === true ? existingClaims.role || "admin" : role,
          ...(role === "sub_admin" && subAdminCoursesByUid.has(uid)
            ? { assignedCourses: subAdminCoursesByUid.get(uid) }
            : {}),
        };
        await fbAuth.setCustomUserClaims(uid, nextClaims);
      } catch (err) {
        logger.warn(`[Claims] Could not set claims for ${uid}:`, err.message);
      }
    }
  }

  report.completedAt = new Date().toISOString();
  return report;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isExecute = args.has("--execute");
  const isDryRun = !isExecute;
  const conflictArg = process.argv.slice(2).find((a) => a.startsWith("--conflict-mode="));
  const conflictMode = conflictArg ? conflictArg.slice("--conflict-mode=".length) : "skip-existing";
  const fromBackupArg = process.argv.slice(2).find((a) => a === "--from-backup" || a.startsWith("--from-backup="));
  const backupDir = fromBackupArg
    ? (fromBackupArg.includes("=") ? fromBackupArg.slice("--from-backup=".length) : DEFAULT_BACKUP_DIR)
    : null;
  const skipPasswords = args.has("--no-passwords") || Boolean(backupDir);

  const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const firebaseProjectId = process.env.FIREBASE_PROJECT_ID || "skillnova-8c019";

  console.log(`[SkillNova Migration] Mode: ${isDryRun ? "DRY RUN (read-only)" : "EXECUTE"}`);
  console.log(`[SkillNova Migration] Target Firebase Project: ${firebaseProjectId}`);
  console.log(
    `[SkillNova Migration] Tables included: ${MIGRATION_TABLE_COLLECTION_MAP.length} (excluded forms: ${EXCLUDED_FORM_TABLES.size}, excluded notifications: ${EXCLUDED_NOTIFICATION_TABLES.size})`,
  );
  console.log(
    `[SkillNova Migration] Storage buckets included: ${MIGRATION_STORAGE_BUCKETS.length} (excluded form buckets: ${EXCLUDED_FORM_BUCKETS.size})`,
  );

  if (backupDir) {
    const resolvedBackup = path.resolve(backupDir);
    if (!fs.existsSync(path.join(resolvedBackup, "tables"))) {
      throw new Error(`Backup directory missing tables/: ${resolvedBackup}`);
    }
    const storageInvPath = path.join(resolvedBackup, "storage", "storage_inventory.json");
    const storageInv = fs.existsSync(storageInvPath)
      ? JSON.parse(fs.readFileSync(storageInvPath, "utf8"))
      : {};
    const authPath = path.join(resolvedBackup, "auth", "auth_users.json");
    const authRaw = fs.existsSync(authPath) ? JSON.parse(fs.readFileSync(authPath, "utf8")) : [];
    const authList = Array.isArray(authRaw) ? authRaw : (authRaw.users || []);

    let fbAuth = null;
    let fbDb = null;
    if (!isDryRun) {
      const fbAdmin = await loadFirebaseAdmin();
      const app =
        process.env.GOOGLE_APPLICATION_CREDENTIALS &&
        fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)
          ? fbAdmin.initializeApp({
              credential: fbAdmin.cert(
                JSON.parse(fs.readFileSync(path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS), "utf8")),
              ),
              projectId: firebaseProjectId,
            })
          : fbAdmin.initializeApp({
              credential: fbAdmin.applicationDefault(),
              projectId: firebaseProjectId,
            });
      fbAuth = fbAdmin.getAuth(app);
      fbDb = fbAdmin.getFirestore(app);
    }

    const report = await runMigration({
      dryRun: isDryRun,
      conflictMode,
      skipOrphanAuth: true,
      skipPasswords,
      env: { ...process.env, STORAGE_PROVIDER: process.env.STORAGE_PROVIDER || "none" },
      fetchTableRows: async (table) => {
        const tablePath = path.join(resolvedBackup, "tables", `${table}.json`);
        if (!fs.existsSync(tablePath)) {
          throw new Error(`Missing backup table file: tables/${table}.json`);
        }
        return JSON.parse(fs.readFileSync(tablePath, "utf8"));
      },
      fetchAuthUsers: async () => authList,
      listBucketFiles: async (bucket) =>
        Array.isArray(storageInv[bucket]?.files) ? storageInv[bucket].files : [],
      fbAuth,
      fbDb,
    });

    console.log(
      JSON.stringify(
        {
          mode: report.mode,
          backupDir,
          firebaseProjectId: report.firebaseProjectId,
          storageProvider: report.storageProvider,
          excludedTables: report.excludedTables,
          excludedBuckets: report.excludedBuckets,
          auth: {
            total: report.auth.total,
            skippedOrphan: report.auth.skippedOrphan,
            skippedProtected: report.auth.skippedProtected,
            skippedExisting: report.auth.skippedExisting,
            readyToImport: report.auth.readyToImport,
          },
          includedTablesCount: Object.keys(report.tables).length,
          expectedRecordsTotal: Object.values(report.tables).reduce((s, t) => s + (t.sourceCount || 0), 0),
          expectedBatchOps: report.expectedBatchOps,
          tables: Object.fromEntries(
            Object.entries(report.tables).map(([k, v]) => [k, { count: v.sourceCount, written: v.written, derived: v.derivedWritten }]),
          ),
          warnings: report.warnings,
          conflictsCount: report.conflicts.length,
          zeroWritesConfirmed: isDryRun && (report.batchesCommitted || 0) === 0,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (isDryRun && (!supabaseUrl || !serviceKey)) {
    const storageCheck = validateStorageConfig(process.env);
    console.log(
      `[Dry Run] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — verified static migration plan (storageProvider=${storageCheck.provider}, valid=${storageCheck.valid}).`,
    );
    return;
  }

  if (!supabaseUrl || !serviceKey) {
    throw new Error("Missing required SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  }

  const fbAdmin = await loadFirebaseAdmin();
  let app;
  if (
    process.env.GOOGLE_APPLICATION_CREDENTIALS &&
    fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)
  ) {
    const serviceAccount = JSON.parse(
      fs.readFileSync(path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS), "utf8"),
    );
    app = fbAdmin.initializeApp({
      credential: fbAdmin.cert(serviceAccount),
      projectId: firebaseProjectId,
      ...(process.env.FIREBASE_STORAGE_BUCKET
        ? { storageBucket: process.env.FIREBASE_STORAGE_BUCKET }
        : {}),
    });
  } else {
    app = fbAdmin.initializeApp({
      credential: fbAdmin.applicationDefault(),
      projectId: firebaseProjectId,
      ...(process.env.FIREBASE_STORAGE_BUCKET
        ? { storageBucket: process.env.FIREBASE_STORAGE_BUCKET }
        : {}),
    });
  }

  const fbAuth = fbAdmin.getAuth(app);
  const fbDb = fbAdmin.getFirestore(app);

  const fetchRest = async (endpoint) => {
    const res = await fetch(`${supabaseUrl}/rest/v1/${endpoint}`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: "application/json",
      },
    });
    if (!res.ok) {
      throw new Error(`Supabase REST ${endpoint} failed (${res.status}): ${await res.text()}`);
    }
    return res.json();
  };

  const storageCfg = validateStorageConfig(process.env);

  const report = await runMigration({
    dryRun: isDryRun,
    conflictMode,
    env: process.env,
    fetchTableRows: (table) => fetchAllSupabaseTable(table, fetchRest),
    fetchAuthUsers: () => fetchAllSupabaseAuthUsers(supabaseUrl, serviceKey),
    listBucketFiles: (bucket) => listBucketObjectsRecursive(bucket, supabaseUrl, serviceKey),
    downloadStorageFile: async (bucket, objPath) => {
      const dlRes = await withRetry(() =>
        fetch(
          `${supabaseUrl}/storage/v1/object/${bucket}/${objPath
            .split("/")
            .map(encodeURIComponent)
            .join("/")}`,
          {
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
            },
          },
        ),
      );
      if (!dlRes.ok) throw new Error(`Download failed HTTP ${dlRes.status}`);
      return Buffer.from(await dlRes.arrayBuffer());
    },
    uploadStorageFile: async ({ destObjectPath, buffer, contentType }) => {
      if (storageCfg.provider === "r2") {
        return uploadToR2({
          endpoint: process.env.R2_ENDPOINT,
          bucket: process.env.R2_BUCKET,
          accessKeyId: process.env.R2_ACCESS_KEY_ID,
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
          publicBaseUrl: process.env.R2_PUBLIC_BASE_URL,
          objectKey: destObjectPath,
          body: buffer,
          contentType,
        });
      }
      if (storageCfg.provider === "firebase") {
        const fbBucket = fbAdmin.getStorage(app).bucket();
        const file = fbBucket.file(destObjectPath);
        const token = crypto.randomUUID();
        await file.save(buffer, {
          resumable: false,
          metadata: { contentType, metadata: { firebaseStorageDownloadTokens: token } },
        });
        const [meta] = await file.getMetadata();
        const url = `https://firebasestorage.googleapis.com/v0/b/${fbBucket.name}/o/${encodeURIComponent(destObjectPath)}?alt=media&token=${token}`;
        return { publicUrl: url, sizeBytes: Number(meta.size) };
      }
      throw new Error(`Unsupported upload provider: ${storageCfg.provider}`);
    },
    fbAuth,
    fbDb,
  });

  if (!isDryRun) {
    const reportPath = path.resolve("scripts/migration-report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
    console.log(`[SkillNova Migration] Report written to ${reportPath}`);
  } else {
    console.log("[Dry Run Summary]", JSON.stringify(report, null, 2));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[SkillNova Migration] Fatal error:", err);
    process.exit(1);
  });
}
