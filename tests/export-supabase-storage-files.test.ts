import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import {
  encodeStorageObjectPath,
  resolveSafeDestPath,
  paginateArray,
  runStorageFileBackup,
} from "../scripts/export-supabase-storage-files.mjs";
import { STORAGE_BUCKETS, withRetry } from "../scripts/migrate-supabase-to-firebase.mjs";

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d && fs.existsSync(d)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  }
});

describe("export-supabase-storage-files.mjs", () => {
  it("preserves all 8 buckets, nested paths, spaces/special characters, and verifies file sizes", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillnova-storage-"));
    tempDirs.push(tmpRoot);

    const invPath = path.join(tmpRoot, "storage_inventory.json");
    const outDir = path.join(tmpRoot, "files");

    const file1Bytes = Buffer.from("avatar-png-bytes");
    const file2Bytes = Buffer.from("receipt-pdf-bytes-123");

    const inventory = {
      "course-materials": { isPublic: false, fileCount: 0, files: [] },
      "course-roadmaps": { isPublic: true, fileCount: 0, files: [] },
      "saturday-special-materials": { isPublic: false, fileCount: 0, files: [] },
      "project-showcase": { isPublic: true, fileCount: 0, files: [] },
      "user-avatars": {
        isPublic: true,
        fileCount: 1,
        files: [{ bucket: "user-avatars", path: "uid-1/my photo (1).png", metadata: { size: file1Bytes.length } }],
      },
      "ai-docs": { isPublic: false, fileCount: 0, files: [] },
      "skillnova-form-submissions": {
        isPublic: false,
        fileCount: 1,
        files: [
          {
            bucket: "skillnova-form-submissions",
            path: "form 1/sub #2/payment proof.pdf",
            metadata: { size: file2Bytes.length },
          },
        ],
      },
      "skillnova-forms-assets": { isPublic: true, fileCount: 0, files: [] },
    };
    fs.writeFileSync(invPath, JSON.stringify(inventory), "utf8");

    expect(encodeStorageObjectPath("form 1/sub #2/payment proof.pdf")).toBe(
      "form%201/sub%20%232/payment%20proof.pdf",
    );

    const report = await runStorageFileBackup({
      env: {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "dummy-test-key",
      },
      inventoryPath: invPath,
      outDir,
      pageSize: 1,
      downloadObject: async (bucket, objPath) => {
        if (bucket === "user-avatars" && objPath === "uid-1/my photo (1).png") return file1Bytes;
        if (bucket === "skillnova-form-submissions") return file2Bytes;
        throw new Error("Unexpected download");
      },
    });

    expect(report.hasErrors).toBe(false);
    expect(report.status).toBe("completed");
    expect(report.totalBuckets).toBe(STORAGE_BUCKETS.length);
    expect(report.totalExpectedFiles).toBe(2);
    expect(report.totalDownloadedFiles).toBe(2);
    expect(report.totalFailedFiles).toBe(0);

    const saved1 = path.join(outDir, "user-avatars", "uid-1", "my photo (1).png");
    const saved2 = path.join(outDir, "skillnova-form-submissions", "form 1", "sub #2", "payment proof.pdf");
    expect(fs.readFileSync(saved1)).toEqual(file1Bytes);
    expect(fs.readFileSync(saved2)).toEqual(file2Bytes);
    expect(fs.existsSync(path.join(outDir, "storage_backup_report.json"))).toBe(true);
    expect(fs.readFileSync(path.join(outDir, "storage_backup_report.json"), "utf8")).not.toContain(
      "dummy-test-key",
    );
  });

  it("paginates items and retries temporary network failures", async () => {
    const pages = paginateArray([1, 2, 3, 4, 5], 2);
    expect(pages).toHaveLength(3);

    let attempts = 0;
    const res = await withRetry(
      async () => {
        attempts += 1;
        if (attempts < 2) throw new Error("Transient ECONNRESET");
        return "ok";
      },
      { retries: 2, baseDelayMs: 5 },
    );
    expect(res).toBe("ok");
    expect(attempts).toBe(2);
  });

  it("never silently skips failed downloads or size mismatches and switches to timestamped dir if non-empty", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillnova-storage-err-"));
    tempDirs.push(tmpRoot);

    const invPath = path.join(tmpRoot, "storage_inventory.json");
    const outDir = path.join(tmpRoot, "files");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "existing.txt"), "keep-me", "utf8");

    const inventory = {
      "user-avatars": {
        isPublic: true,
        fileCount: 2,
        files: [
          { bucket: "user-avatars", path: "good.png", metadata: { size: 4 } },
          { bucket: "user-avatars", path: "corrupt.png", metadata: { size: 999 } },
        ],
      },
    };
    fs.writeFileSync(invPath, JSON.stringify(inventory), "utf8");

    const report = await runStorageFileBackup({
      env: {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "dummy-test-key",
      },
      inventoryPath: invPath,
      outDir,
      downloadObject: async (_b, p) => (p === "good.png" ? Buffer.from("1234") : Buffer.from("short")),
    });

    // Switched to timestamped directory instead of overwriting existing `files/`
    expect(report.outputDir).not.toBe(path.resolve(outDir));
    expect(fs.readFileSync(path.join(outDir, "existing.txt"), "utf8")).toBe("keep-me");

    expect(report.hasErrors).toBe(true);
    expect(report.status).toBe("completed_with_errors");
    expect(report.totalDownloadedFiles).toBe(1);
    expect(report.totalFailedFiles).toBe(1);
    expect(report.buckets["user-avatars"].failedFiles[0].objectPath).toBe("corrupt.png");
    expect(report.buckets["user-avatars"].failedFiles[0].error).toContain("size mismatch");
  });

  it("blocks path traversal and rejects missing credentials", async () => {
    expect(() => resolveSafeDestPath("/tmp/base", "bucket", "../../etc/passwd")).toThrow(
      /Unsafe relative path segment/,
    );
    await expect(runStorageFileBackup({ env: {} })).rejects.toThrow(
      /Missing required SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/,
    );
  });

  it("recovers from private-bucket HTTP 400 via /object/authenticated and /object/sign fallbacks and captures sanitized error body on failure", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillnova-storage-400-"));
    tempDirs.push(tmpRoot);

    const invPath = path.join(tmpRoot, "storage_inventory.json");
    const outDir1 = path.join(tmpRoot, "files1");
    const outDir2 = path.join(tmpRoot, "files2");

    const fileBytes = Buffer.from("private-payment-proof");
    fs.writeFileSync(
      invPath,
      JSON.stringify({
        "skillnova-form-submissions": {
          isPublic: false,
          fileCount: 1,
          files: [
            {
              bucket: "skillnova-form-submissions",
              path: "817b27e5/payments/photo.jpeg",
              metadata: { size: fileBytes.length },
            },
          ],
        },
      }),
      "utf8",
    );

    const originalFetch = globalThis.fetch;
    try {
      // Case A: /object/{bucket}/{path} returns HTTP 400, /object/sign succeeds
      globalThis.fetch = async (url) => {
        const u = String(url);
        if (u.includes("?token=abc")) {
          return new Response(fileBytes, { status: 200 });
        }
        if (u.includes("/storage/v1/object/skillnova-form-submissions/")) {
          return new Response(
            JSON.stringify({ statusCode: "400", error: "InvalidJWT", message: "compact JWS must have 3 parts" }),
            { status: 400 },
          );
        }
        if (u.includes("/storage/v1/object/authenticated/")) {
          return new Response(
            JSON.stringify({ statusCode: "400", error: "InvalidJWT", message: "compact JWS must have 3 parts" }),
            { status: 400 },
          );
        }
        if (u.includes("/storage/v1/object/sign/skillnova-form-submissions/")) {
          return new Response(
            JSON.stringify({ signedURL: "/object/sign/skillnova-form-submissions/817b27e5/payments/photo.jpeg?token=abc" }),
            { status: 200 },
          );
        }
        return new Response("not found", { status: 404 });
      };

      const okReport = await runStorageFileBackup({
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test_key_never_logged",
        },
        inventoryPath: invPath,
        outDir: outDir1,
      });

      expect(okReport.hasErrors).toBe(false);
      expect(okReport.totalDownloadedFiles).toBe(1);
      expect(
        fs.readFileSync(path.join(outDir1, "skillnova-form-submissions", "817b27e5", "payments", "photo.jpeg")),
      ).toEqual(fileBytes);

      // Case B: All endpoints fail -> exact sanitized JSON error body captured without secret
      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({ statusCode: "400", error: "Bucket not found", message: "Bucket not found" }),
          { status: 400 },
        );

      const failReport = await runStorageFileBackup({
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test_key_never_logged",
        },
        inventoryPath: invPath,
        outDir: outDir2,
      });

      expect(failReport.hasErrors).toBe(true);
      expect(failReport.errors[0].error).toContain("Bucket not found");
      expect(failReport.errors[0].error).not.toContain("sb_secret_test_key_never_logged");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
