#!/usr/bin/env node
/**
 * Read-Only Full Supabase Backup Exporter (ktjnzjhypwwtpciikwnf)
 *
 * - Exports all 51 mapped tables into separate JSON files preserving every column, ID, null, timestamp, and FK.
 * - Uses ordered pagination for >1,000-row tables and never silently skips failed pages or tables.
 * - Exports sanitized Auth user metadata (strips encrypted_password and auth tokens).
 * - Inventories all 8 Storage buckets recursively without downloading file binaries.
 * - Does NOT connect to Firebase, does NOT write to Firebase or Supabase, and never prints secrets.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  TABLE_COLLECTION_MAP,
  TABLE_ORDER_BY,
  STORAGE_BUCKETS,
  deterministicDocId,
  withRetry,
  fetchAllSupabaseAuthUsers,
  listBucketObjectsRecursive,
} from "./migrate-supabase-to-firebase.mjs";

export function sanitizeAuthUser(user) {
  const safeUser = {
    id: user.id ?? null,
    aud: user.aud ?? null,
    role: user.role ?? null,
    email: user.email ?? null,
    phone: user.phone ?? null,
    email_confirmed_at: user.email_confirmed_at ?? null,
    phone_confirmed_at: user.phone_confirmed_at ?? null,
    confirmed_at: user.confirmed_at ?? null,
    last_sign_in_at: user.last_sign_in_at ?? null,
    created_at: user.created_at ?? null,
    updated_at: user.updated_at ?? null,
    is_anonymous: Boolean(user.is_anonymous),
    banned_until: user.banned_until ?? null,
    app_metadata: user.app_metadata ?? {},
    user_metadata: user.user_metadata ?? {},
    identities: Array.isArray(user.identities)
      ? user.identities.map((idObj) => ({
          id: idObj?.id ?? null,
          user_id: idObj?.user_id ?? null,
          provider: idObj?.provider ?? null,
          created_at: idObj?.created_at ?? null,
          updated_at: idObj?.updated_at ?? null,
          last_sign_in_at: idObj?.last_sign_in_at ?? null,
        }))
      : [],
  };
  return safeUser;
}

export async function exportTableOrdered(table, fetchRestFn, { pageSize = 1000 } = {}) {
  const rows = [];
  const seenKeys = new Set();
  let offset = 0;
  let pagesFetched = 0;
  const orderBy = TABLE_ORDER_BY[table] || "id.asc";

  while (true) {
    let chunk;
    try {
      chunk = await withRetry(() =>
        fetchRestFn(`${table}?select=*&order=${orderBy}&limit=${pageSize}&offset=${offset}`),
      );
    } catch (err) {
      // Fallback only if the table has no `id` column (HTTP 400 from PostgREST)
      const msg = String(err?.message || "");
      if (msg.includes("(400)") && orderBy === "id.asc") {
        chunk = await withRetry(() =>
          fetchRestFn(`${table}?select=*&order=created_at.asc&limit=${pageSize}&offset=${offset}`),
        );
      } else {
        throw err;
      }
    }

    pagesFetched += 1;
    if (!Array.isArray(chunk)) {
      throw new Error(`Unexpected non-array response on ${table} offset=${offset}`);
    }
    if (chunk.length === 0) break;

    for (const row of chunk) {
      const dedupeKey = deterministicDocId(table, row);
      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        rows.push(row);
      }
    }

    if (chunk.length < pageSize) break;
    offset += pageSize;
  }

  return { rows, pagesFetched };
}

export async function runSupabaseBackupExport({
  env = process.env,
  outDir,
  fetchRest,
  fetchAuthUsers,
  listBucketFiles,
  fetchSecurityInfo,
  pageSize = 1000,
} = {}) {
  const supabaseUrl = (env.SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!supabaseUrl || !serviceKey) {
    throw new Error("Missing required SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable.");
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const targetDir = path.resolve(outDir || path.join("supabase", "backups", `full_export_${timestamp}`));
  const tablesDir = path.join(targetDir, "tables");
  const authDir = path.join(targetDir, "auth");
  const storageDir = path.join(targetDir, "storage");
  const securityDir = path.join(targetDir, "security");

  fs.mkdirSync(tablesDir, { recursive: true });
  fs.mkdirSync(authDir, { recursive: true });
  fs.mkdirSync(storageDir, { recursive: true });
  fs.mkdirSync(securityDir, { recursive: true });

  const defaultFetchRest = async (endpoint) => {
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

  const restFn = fetchRest || defaultFetchRest;
  const authFn = fetchAuthUsers || (() => fetchAllSupabaseAuthUsers(supabaseUrl, serviceKey));
  const listStorageFn =
    listBucketFiles || ((bucket) => listBucketObjectsRecursive(bucket, supabaseUrl, serviceKey));

  const report = {
    startedAt: new Date().toISOString(),
    outputDir: targetDir,
    totalTablesMapped: TABLE_COLLECTION_MAP.length,
    tablesSucceeded: 0,
    tablesFailed: 0,
    tables: {},
    auth: { exportedCount: 0, error: null },
    storage: { totalBuckets: STORAGE_BUCKETS.length, totalFiles: 0, buckets: {} },
    security: {
      restOpenApiAvailable: false,
      postgresCatalogLimitation:
        "PostgREST (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) cannot query pg_policies, pg_proc, pg_trigger, or pg_constraint directly without a dedicated SQL RPC or direct DATABASE_URL (PostgreSQL connection).",
      error: null,
    },
    errors: [],
    hasErrors: false,
  };

  // 1. Export all 51 mapped tables into separate JSON files
  for (const [tableName] of TABLE_COLLECTION_MAP) {
    try {
      const { rows, pagesFetched } = await exportTableOrdered(tableName, restFn, { pageSize });
      const filePath = path.join(tablesDir, `${tableName}.json`);
      fs.writeFileSync(filePath, JSON.stringify(rows, null, 2), "utf8");
      report.tables[tableName] = {
        status: "exported",
        recordCount: rows.length,
        pagesFetched,
        file: `tables/${tableName}.json`,
      };
      report.tablesSucceeded += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      report.tables[tableName] = {
        status: "failed",
        recordCount: 0,
        error: message,
      };
      report.tablesFailed += 1;
      report.errors.push({ scope: "table", target: tableName, error: message });
    }
  }

  // 2. Export sanitized Auth users (strip encrypted_password and tokens)
  try {
    const rawUsers = await authFn();
    const safeUsers = (Array.isArray(rawUsers) ? rawUsers : []).map(sanitizeAuthUser);
    fs.writeFileSync(path.join(authDir, "auth_users.json"), JSON.stringify(safeUsers, null, 2), "utf8");
    report.auth.exportedCount = safeUsers.length;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    report.auth.error = message;
    report.errors.push({ scope: "auth", target: "auth_users", error: message });
  }

  // 3. Inventory all 8 Storage buckets recursively (no file downloads)
  const storageInventory = {};
  for (const bucketInfo of STORAGE_BUCKETS) {
    const bucket = bucketInfo.name;
    try {
      const files = await listStorageFn(bucket);
      storageInventory[bucket] = {
        isPublic: bucketInfo.isPublic,
        fileCount: files.length,
        files,
      };
      report.storage.buckets[bucket] = {
        status: "inventoried",
        isPublic: bucketInfo.isPublic,
        fileCount: files.length,
      };
      report.storage.totalFiles += files.length;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      report.storage.buckets[bucket] = {
        status: "failed",
        error: message,
      };
      report.errors.push({ scope: "storage", target: bucket, error: message });
    }
  }
  fs.writeFileSync(
    path.join(storageDir, "storage_inventory.json"),
    JSON.stringify(storageInventory, null, 2),
    "utf8",
  );

  // 4. Export available REST schema/security metadata (read-only)
  try {
    const secInfo = fetchSecurityInfo
      ? await fetchSecurityInfo()
      : await (async () => {
          const res = await fetch(`${supabaseUrl}/rest/v1/`, {
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              Accept: "application/openapi+json",
            },
          });
          if (!res.ok) {
            throw new Error(`OpenAPI inspection returned HTTP ${res.status}`);
          }
          const spec = await res.json();
          return {
            exportedAt: new Date().toISOString(),
            exposedRestPaths: Object.keys(spec?.paths || {}),
            exposedDefinitions: Object.keys(spec?.definitions || {}),
            note: "Full RLS policies (pg_policies), SECURITY DEFINER functions (pg_proc), and triggers (pg_trigger) require direct PostgreSQL DATABASE_URL or Supabase CLI inspection.",
          };
        })();
    fs.writeFileSync(
      path.join(securityDir, "database_security_info.json"),
      JSON.stringify(secInfo, null, 2),
      "utf8",
    );
    report.security.restOpenApiAvailable = true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    report.security.error = message;
    // Non-fatal informational limitation, recorded in security report
    fs.writeFileSync(
      path.join(securityDir, "database_security_info.json"),
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          restOpenApiAvailable: false,
          error: message,
          limitation: report.security.postgresCatalogLimitation,
        },
        null,
        2,
      ),
      "utf8",
    );
  }

  report.completedAt = new Date().toISOString();
  report.hasErrors = report.errors.length > 0;
  fs.writeFileSync(path.join(targetDir, "backup_report.json"), JSON.stringify(report, null, 2), "utf8");

  return report;
}

async function main() {
  const outArg = process.argv.slice(2).find((a) => a.startsWith("--out-dir="));
  const outDir = outArg ? outArg.slice("--out-dir=".length) : undefined;

  const report = await runSupabaseBackupExport({ env: process.env, outDir });
  console.log(`[Supabase Backup] Output Directory: ${report.outputDir}`);
  console.log(
    `[Supabase Backup] Tables: ${report.tablesSucceeded}/${report.totalTablesMapped} exported, ${report.tablesFailed} failed`,
  );
  console.log(`[Supabase Backup] Auth Users exported (sanitized): ${report.auth.exportedCount}`);
  console.log(`[Supabase Backup] Storage Files inventoried: ${report.storage.totalFiles} across ${report.storage.totalBuckets} buckets`);

  if (report.hasErrors) {
    console.error(`[Supabase Backup] Completed with ${report.errors.length} error(s). See backup_report.json.`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[Supabase Backup] Fatal error:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
