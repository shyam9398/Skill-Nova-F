#!/usr/bin/env node
/**
 * Read-Only Supabase Storage File Backup Exporter (ktjnzjhypwwtpciikwnf)
 *
 * - Reads exclusively from an existing `storage_inventory.json` (downloads nothing outside it).
 * - Preserves all 8 buckets, nested paths, spaces/special characters, filenames, and extensions.
 * - Retries transient network errors, verifies downloaded byte sizes, and never silently skips failures.
 * - Never overwrites existing files (switches to a timestamped `files_<timestamp>` directory if non-empty).
 * - Zero Firebase connections, zero Supabase writes/deletes, and never logs/saves credentials.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { STORAGE_BUCKETS, withRetry } from "./migrate-supabase-to-firebase.mjs";

export const DEFAULT_INVENTORY_PATH = path.join(
  "supabase",
  "backups",
  "full_export_2026-12-09T10-21-14-684Z",
  "storage",
  "storage_inventory.json",
);

export const DEFAULT_FILES_DIR = path.join(
  "supabase",
  "backups",
  "full_export_2026-12-09T10-21-14-684Z",
  "storage",
  "files",
);

export function paginateArray(items, pageSize = 50) {
  const pages = [];
  for (let i = 0; i < items.length; i += pageSize) {
    pages.push(items.slice(i, i + pageSize));
  }
  return pages;
}

export function encodeStorageObjectPath(objectPath) {
  return String(objectPath)
    .split("/")
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export function resolveSafeDestPath(baseDir, bucket, objectPath) {
  const cleanSegments = String(objectPath)
    .split("/")
    .filter((s) => s.length > 0);
  if (cleanSegments.some((s) => s === "." || s === "..")) {
    throw new Error(`Unsafe relative path segment in "${objectPath}"`);
  }
  const baseResolved = path.resolve(baseDir);
  const destResolved = path.resolve(baseResolved, bucket, ...cleanSegments);
  const rel = path.relative(baseResolved, destResolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path traversal blocked for "${bucket}/${objectPath}"`);
  }
  return destResolved;
}

export function resolveNonOverwritingOutputDir(preferredDir) {
  const resolved = path.resolve(preferredDir);
  if (!fs.existsSync(resolved)) return resolved;
  const entries = fs.readdirSync(resolved);
  if (entries.length === 0) return resolved;

  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  return path.resolve(`${resolved}_${ts}`);
}

export async function runStorageFileBackup({
  env = process.env,
  inventoryPath = DEFAULT_INVENTORY_PATH,
  outDir = DEFAULT_FILES_DIR,
  downloadObject,
  pageSize = 50,
} = {}) {
  const supabaseUrl = (env.SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!supabaseUrl || !serviceKey) {
    throw new Error("Missing required SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable.");
  }

  const resolvedInventory = path.resolve(inventoryPath);
  if (!fs.existsSync(resolvedInventory)) {
    throw new Error(`Storage inventory file not found: ${resolvedInventory}`);
  }

  const inventory = JSON.parse(fs.readFileSync(resolvedInventory, "utf8"));
  const targetFilesDir = resolveNonOverwritingOutputDir(outDir);
  fs.mkdirSync(targetFilesDir, { recursive: true });

  const parseSafeErrorBody = async (res) => {
    try {
      const rawText = await res.text();
      if (!rawText) return "";
      try {
        const parsed = JSON.parse(rawText);
        return JSON.stringify({
          statusCode: parsed.statusCode ?? res.status,
          error: parsed.error ?? null,
          message: parsed.message ?? null,
        });
      } catch {
        return rawText.slice(0, 300);
      }
    } catch {
      return "";
    }
  };

  const defaultDownloadObject = async (bucket, objPath) => {
    const encodedBucket = encodeURIComponent(bucket);
    const encodedPath = encodeStorageObjectPath(objPath);
    const authHeaders = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    };

    // 1. Standard object endpoint
    const primaryUrl = `${supabaseUrl}/storage/v1/object/${encodedBucket}/${encodedPath}`;
    const primaryRes = await withRetry(() => fetch(primaryUrl, { method: "GET", headers: authHeaders }));
    if (primaryRes.ok) {
      return Buffer.from(await primaryRes.arrayBuffer());
    }
    const primaryErrBody = await parseSafeErrorBody(primaryRes);

    // 2. Private-bucket authenticated endpoint fallback
    if (primaryRes.status === 400 || primaryRes.status === 401 || primaryRes.status === 403) {
      const authUrl = `${supabaseUrl}/storage/v1/object/authenticated/${encodedBucket}/${encodedPath}`;
      const authRes = await withRetry(() => fetch(authUrl, { method: "GET", headers: authHeaders }));
      if (authRes.ok) {
        return Buffer.from(await authRes.arrayBuffer());
      }
      const authErrBody = await parseSafeErrorBody(authRes);

      // 3. Signed URL fallback (read-only temporary download URL)
      const signEndpoint = `${supabaseUrl}/storage/v1/object/sign/${encodedBucket}/${encodedPath}`;
      const signRes = await withRetry(() =>
        fetch(signEndpoint, {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ expiresIn: 120 }),
        }),
      );
      if (signRes.ok) {
        const signJson = await signRes.json();
        const relSigned = signJson?.signedURL || signJson?.signedUrl;
        if (typeof relSigned === "string" && relSigned.length > 0) {
          const fullSignedUrl = relSigned.startsWith("http")
            ? relSigned
            : `${supabaseUrl}/storage/v1${relSigned.startsWith("/") ? "" : "/"}${relSigned}`;
          const dlSignedRes = await withRetry(() => fetch(fullSignedUrl, { method: "GET" }));
          if (dlSignedRes.ok) {
            return Buffer.from(await dlSignedRes.arrayBuffer());
          }
          const signedDlBody = await parseSafeErrorBody(dlSignedRes);
          throw new Error(
            `Download failed HTTP ${dlSignedRes.status} via signed URL for ${bucket}/${objPath}: ${signedDlBody}`,
          );
        }
      }
      const signErrBody = await parseSafeErrorBody(signRes);
      throw new Error(
        `Download failed for ${bucket}/${objPath} (object HTTP ${primaryRes.status}: ${primaryErrBody}; authenticated HTTP ${authRes.status}: ${authErrBody}; sign HTTP ${signRes.status}: ${signErrBody})`,
      );
    }

    throw new Error(`Download failed HTTP ${primaryRes.status} for ${bucket}/${objPath}: ${primaryErrBody}`);
  };

  const dlFn = downloadObject || defaultDownloadObject;

  const bucketNames = Array.from(
    new Set([...STORAGE_BUCKETS.map((b) => b.name), ...Object.keys(inventory)]),
  );

  const report = {
    startedAt: new Date().toISOString(),
    inventoryPath: resolvedInventory,
    outputDir: targetFilesDir,
    totalBuckets: bucketNames.length,
    totalExpectedFiles: 0,
    totalDownloadedFiles: 0,
    totalFailedFiles: 0,
    buckets: {},
    errors: [],
    hasErrors: false,
    status: "completed",
  };

  for (const bucket of bucketNames) {
    const bucketInfo = inventory[bucket];
    const files = Array.isArray(bucketInfo?.files) ? bucketInfo.files : [];
    const bucketDir = path.join(targetFilesDir, bucket);
    fs.mkdirSync(bucketDir, { recursive: true });

    const bucketReport = {
      expectedCount: files.length,
      downloadedCount: 0,
      failedCount: 0,
      downloadedFiles: [],
      failedFiles: [],
    };
    report.totalExpectedFiles += files.length;

    const pages = paginateArray(files, pageSize);
    for (const page of pages) {
      for (const fileObj of page) {
        const objPath = String(fileObj?.path || "");
        if (!objPath) {
          const msg = `Invalid empty object path in bucket ${bucket}`;
          bucketReport.failedCount += 1;
          bucketReport.failedFiles.push({ path: objPath, error: msg });
          report.totalFailedFiles += 1;
          report.errors.push({ bucket, path: objPath, error: msg });
          continue;
        }

        try {
          const destPath = resolveSafeDestPath(targetFilesDir, bucket, objPath);
          if (fs.existsSync(destPath)) {
            throw new Error(`Destination file already exists (overwrite blocked): ${destPath}`);
          }

          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          const buf = await dlFn(bucket, objPath);
          if (!Buffer.isBuffer(buf)) {
            throw new Error(`Download did not return a binary Buffer for ${bucket}/${objPath}`);
          }

          const expectedSize = Number(fileObj?.metadata?.size);
          if (Number.isFinite(expectedSize) && expectedSize >= 0 && buf.length !== expectedSize) {
            throw new Error(
              `Downloaded size mismatch for ${bucket}/${objPath}: expected ${expectedSize} bytes, got ${buf.length} bytes`,
            );
          }

          fs.writeFileSync(destPath, buf, { flag: "wx" });
          const writtenStat = fs.statSync(destPath);
          if (writtenStat.size !== buf.length) {
            throw new Error(
              `Disk write verification failed for ${destPath}: expected ${buf.length}, got ${writtenStat.size}`,
            );
          }

          bucketReport.downloadedCount += 1;
          bucketReport.downloadedFiles.push({
            objectPath: objPath,
            localPath: destPath,
            sizeBytes: writtenStat.size,
          });
          report.totalDownloadedFiles += 1;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          bucketReport.failedCount += 1;
          bucketReport.failedFiles.push({ objectPath: objPath, error: message });
          report.totalFailedFiles += 1;
          report.errors.push({ bucket, path: objPath, error: message });
        }
      }
    }

    report.buckets[bucket] = bucketReport;
  }

  report.completedAt = new Date().toISOString();
  report.hasErrors = report.totalFailedFiles > 0;
  report.status = report.hasErrors ? "completed_with_errors" : "completed";

  const reportPath = path.join(targetFilesDir, "storage_backup_report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
  report.reportPath = reportPath;

  return report;
}

async function main() {
  const args = process.argv.slice(2);
  const invArg = args.find((a) => a.startsWith("--inventory="));
  const outArg = args.find((a) => a.startsWith("--out-dir="));

  const report = await runStorageFileBackup({
    env: process.env,
    inventoryPath: invArg ? invArg.slice("--inventory=".length) : DEFAULT_INVENTORY_PATH,
    outDir: outArg ? outArg.slice("--out-dir=".length) : DEFAULT_FILES_DIR,
  });

  console.log(`[Storage Backup] Output Directory: ${report.outputDir}`);
  console.log(
    `[Storage Backup] Downloaded: ${report.totalDownloadedFiles}/${report.totalExpectedFiles} files across ${report.totalBuckets} buckets (failed=${report.totalFailedFiles})`,
  );
  console.log(`[Storage Backup] Report: ${report.reportPath}`);

  if (report.hasErrors) {
    console.error(`[Storage Backup] Completed with ${report.totalFailedFiles} failed file(s).`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[Storage Backup] Fatal error:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
