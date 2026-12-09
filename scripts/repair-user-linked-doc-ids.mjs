#!/usr/bin/env node
/**
 * Idempotent Repair Script for User-Linked Collection Document IDs (`students`, `user_roles`, `sub_admins`).
 *
 * Re-keys documents created with Supabase row UUIDs so Firestore doc ID == `row.user_id` ({uid}),
 * matching `AuthContext.tsx` and `database/firestore.rules`.
 *
 * Default mode: DRY RUN (zero writes, zero deletes).
 * Pass `--execute` ONLY after explicit approval.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  PROTECTED_SUPER_ADMIN_UID,
  PROTECTED_SUPER_ADMIN_EMAIL,
  loadFirebaseAdmin,
  withRetry,
} from "./migrate-supabase-to-firebase.mjs";

export const USER_LINKED_COLLECTIONS = ["students", "user_roles", "sub_admins"];
export const LEGACY_ADMIN_ALIAS_UIDS = new Set(["6c1e1aca-b160-42e0-83db-8bc804b6e69b"]);

async function listAllAuthUids(auth) {
  const uids = new Set();
  if (!auth || typeof auth.listUsers !== "function") return uids;
  let pageToken;
  do {
    const res = await withRetry(() => auth.listUsers(1000, pageToken));
    for (const u of res.users || []) {
      if (u?.uid) uids.add(u.uid);
    }
    pageToken = res.pageToken;
  } while (pageToken);
  return uids;
}

export async function runRepairPlan({ db, auth = null, dryRun = true, collections = USER_LINKED_COLLECTIONS } = {}) {
  const authUidSet = await listAllAuthUids(auth);

  const plan = {
    mode: dryRun ? "dry-run" : "execute",
    projectId: "skillnova-8c019",
    authUsersLoaded: authUidSet.size,
    collections: {},
    collisions: [],
    duplicateUserIds: [],
    protectedSkipped: [],
    legacyAliasesSkipped: [],
    unlinkedAuthSkipped: [],
    executed: { created: 0, verified: 0, deletedOld: 0, failed: 0 },
  };

  for (const col of collections) {
    const snap = await withRetry(() => db.collection(col).get());
    const existingIds = new Set(snap.docs.map((d) => d.id));
    const seenTargetUserIds = new Map();

    const colPlan = {
      totalDocs: snap.size,
      alreadyKeyedByUserId: 0,
      toCreate: [],
      toDeleteOldIds: [],
      skippedProtected: 0,
      skippedLegacyAlias: 0,
      skippedMissingAuth: 0,
      collisions: 0,
    };

    for (const docSnap of snap.docs) {
      const data = docSnap.data() || {};
      const oldId = docSnap.id;
      const targetUserId = data.user_id ? String(data.user_id).trim() : "";
      const emailLower = String(data.email || "").trim().toLowerCase();

      if (
        oldId === PROTECTED_SUPER_ADMIN_UID ||
        targetUserId === PROTECTED_SUPER_ADMIN_UID ||
        (emailLower && emailLower === PROTECTED_SUPER_ADMIN_EMAIL)
      ) {
        colPlan.skippedProtected += 1;
        plan.protectedSkipped.push({ collection: col, docId: oldId });
        continue;
      }

      if (LEGACY_ADMIN_ALIAS_UIDS.has(oldId) || LEGACY_ADMIN_ALIAS_UIDS.has(targetUserId)) {
        colPlan.skippedLegacyAlias += 1;
        plan.legacyAliasesSkipped.push({ collection: col, docId: oldId, userId: targetUserId });
        continue;
      }

      if (!targetUserId) {
        colPlan.collisions += 1;
        plan.collisions.push({ collection: col, oldId, reason: "MISSING_USER_ID_FIELD" });
        continue;
      }

      if (col === "user_roles" && authUidSet.size > 0 && !authUidSet.has(targetUserId)) {
        colPlan.skippedMissingAuth += 1;
        plan.unlinkedAuthSkipped.push({ collection: col, docId: oldId, userId: targetUserId });
        continue;
      }

      if (oldId === targetUserId) {
        colPlan.alreadyKeyedByUserId += 1;
        seenTargetUserIds.set(targetUserId, oldId);
        continue;
      }

      if (seenTargetUserIds.has(targetUserId)) {
        plan.duplicateUserIds.push({
          collection: col,
          userId: targetUserId,
          firstDocId: seenTargetUserIds.get(targetUserId),
          duplicateDocId: oldId,
        });
        continue;
      }
      seenTargetUserIds.set(targetUserId, oldId);

      const destinationExists = existingIds.has(targetUserId);
      if (destinationExists) {
        colPlan.collisions += 1;
        plan.collisions.push({
          collection: col,
          oldId,
          targetUserId,
          reason: "DESTINATION_DOC_ALREADY_EXISTS",
        });
        continue;
      }

      colPlan.toCreate.push({ collection: col, targetId: targetUserId, sourceOldId: oldId });
      colPlan.toDeleteOldIds.push({ collection: col, oldId, targetId: targetUserId });

      if (!dryRun) {
        const destRef = db.collection(col).doc(targetUserId);
        const oldRef = db.collection(col).doc(oldId);
        try {
          await withRetry(() => destRef.create({ ...data }));
          plan.executed.created += 1;

          const verifySnap = await withRetry(() => destRef.get());
          if (!verifySnap.exists || String(verifySnap.data()?.user_id || "") !== targetUserId) {
            throw new Error(`Post-write verification failed for ${col}/${targetUserId}`);
          }
          plan.executed.verified += 1;

          await withRetry(() => oldRef.delete());
          plan.executed.deletedOld += 1;
        } catch (err) {
          plan.executed.failed += 1;
          plan.collisions.push({
            collection: col,
            oldId,
            targetUserId,
            reason: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    plan.collections[col] = colPlan;
  }

  return plan;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isExecute = args.has("--execute");
  const dryRun = !isExecute;
  const projectId = process.env.FIREBASE_PROJECT_ID || "skillnova-8c019";

  const fbAdmin = await loadFirebaseAdmin();
  const app =
    process.env.GOOGLE_APPLICATION_CREDENTIALS &&
    fs.existsSync(path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS))
      ? fbAdmin.initializeApp({
          credential: fbAdmin.cert(
            JSON.parse(fs.readFileSync(path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS), "utf8")),
          ),
          projectId,
        })
      : fbAdmin.initializeApp({
          credential: fbAdmin.applicationDefault(),
          projectId,
        });

  const db = fbAdmin.getFirestore(app);
  const auth = fbAdmin.getAuth(app);
  const plan = await runRepairPlan({ db, auth, dryRun });
  console.log(JSON.stringify(plan, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[Repair ERROR]", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
