import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import {
  sanitizeAuthUser,
  exportTableOrdered,
  runSupabaseBackupExport,
} from "../scripts/export-supabase-full-backup.mjs";
import { TABLE_COLLECTION_MAP, STORAGE_BUCKETS } from "../scripts/migrate-supabase-to-firebase.mjs";

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("export-supabase-full-backup.mjs", () => {
  it("exports all 51 mapped tables into separate JSON files preserving nulls, timestamps, IDs, and FKs", async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "skillnova-backup-"));
    tempDirs.push(outDir);

    const sampleLearningResource = {
      id: "lr-1",
      course_id: "c-1",
      module_id: null,
      topic_id: "t-1",
      resource_type: "notes",
      title: "Intro PDF",
      scheduled_release_at: null,
      created_at: "2026-12-01T10:00:00Z",
    };

    const report = await runSupabaseBackupExport({
      env: {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "dummy-test-key",
      },
      outDir,
      fetchRest: async (endpoint) => {
        if (endpoint.startsWith("learning_resources?")) return [sampleLearningResource];
        return [];
      },
      fetchAuthUsers: async () => [
        {
          id: "u-1",
          email: "student1@student.skillnova.edu",
          encrypted_password: "$2a$10$SECRET_HASH_SHOULD_NOT_BE_EXPORTED",
          confirmation_token: "SECRET_TOKEN",
          recovery_token: "SECRET_RECOVERY",
          email_confirmed_at: "2026-12-01T00:00:00Z",
          user_metadata: { full_name: "Student One" },
        },
      ],
      listBucketFiles: async (bucket) =>
        bucket === "course-materials"
          ? [{ bucket, path: "week1/slides.pdf", id: "obj-1", metadata: { size: 1234 } }]
          : [],
      fetchSecurityInfo: async () => ({
        exposedRestPaths: ["/courses", "/learning_resources"],
      }),
    });

    expect(report.hasErrors).toBe(false);
    expect(report.totalTablesMapped).toBe(51);
    expect(report.tablesSucceeded).toBe(51);
    expect(report.tablesFailed).toBe(0);
    expect(report.storage.totalBuckets).toBe(STORAGE_BUCKETS.length);
    expect(report.storage.totalFiles).toBe(1);
    expect(report.auth.exportedCount).toBe(1);

    for (const [tableName] of TABLE_COLLECTION_MAP) {
      const p = path.join(outDir, "tables", `${tableName}.json`);
      expect(fs.existsSync(p)).toBe(true);
    }

    const exportedLr = JSON.parse(
      fs.readFileSync(path.join(outDir, "tables", "learning_resources.json"), "utf8"),
    );
    expect(exportedLr).toEqual([sampleLearningResource]);
    expect(exportedLr[0].module_id).toBeNull();
    expect(exportedLr[0].scheduled_release_at).toBeNull();

    const authText = fs.readFileSync(path.join(outDir, "auth", "auth_users.json"), "utf8");
    expect(authText).not.toContain("SECRET_HASH_SHOULD_NOT_BE_EXPORTED");
    expect(authText).not.toContain("SECRET_TOKEN");
    expect(authText).not.toContain("SECRET_RECOVERY");
    expect(authText).not.toContain("dummy-test-key");
  });

  it("uses ordered pagination for tables with >1,000 records and deduplicates", async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      id: `row-${String(i).padStart(4, "0")}`,
      seq: i,
    }));
    const page2 = [
      { id: "row-0999", seq: 999 }, // boundary overlap
      ...Array.from({ length: 350 }, (_, i) => ({
        id: `row-${String(1000 + i).padStart(4, "0")}`,
        seq: 1000 + i,
      })),
    ];

    const endpoints = [];
    const { rows, pagesFetched } = await exportTableOrdered("student_activities", async (ep) => {
      endpoints.push(ep);
      return ep.includes("offset=0") ? page1 : page2;
    });

    expect(endpoints[0]).toContain("order=id.asc");
    expect(endpoints[1]).toContain("offset=1000");
    expect(pagesFetched).toBe(2);
    expect(rows).toHaveLength(1350);
  });

  it("never silently skips failed pages or tables and records errors in backup_report.json", async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "skillnova-backup-err-"));
    tempDirs.push(outDir);

    const report = await runSupabaseBackupExport({
      env: {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "dummy-test-key",
      },
      outDir,
      pageSize: 2,
      fetchRest: async (endpoint) => {
        if (endpoint.startsWith("courses?")) {
          if (endpoint.includes("offset=0")) {
            return [{ id: "c1" }, { id: "c2" }];
          }
          throw new Error("Simulated page 2 failure (500)");
        }
        return [];
      },
      fetchAuthUsers: async () => [],
      listBucketFiles: async () => [],
      fetchSecurityInfo: async () => ({}),
    });

    expect(report.hasErrors).toBe(true);
    expect(report.tablesFailed).toBe(1);
    expect(report.tables.courses.status).toBe("failed");
    expect(report.tables.courses.error).toContain("Simulated page 2 failure");
    expect(report.errors.some((e) => e.scope === "table" && e.target === "courses")).toBe(true);
  });

  it("sanitizes auth users and rejects missing environment credentials cleanly", async () => {
    const sanitized = sanitizeAuthUser({
      id: "u1",
      email: "a@b.com",
      encrypted_password: "hash",
      confirmation_token: "tok",
    });
    expect("encrypted_password" in sanitized).toBe(false);
    expect("confirmation_token" in sanitized).toBe(false);

    await expect(runSupabaseBackupExport({ env: {} })).rejects.toThrow(
      /Missing required SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/,
    );
  });
});
