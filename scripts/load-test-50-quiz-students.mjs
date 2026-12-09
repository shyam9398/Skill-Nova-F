#!/usr/bin/env node
/**
 * Reproducible 50-Student Simultaneous Quiz Load Test Script (Local/Emulator Only)
 *
 * Usage (against running local `backend/server/server.mjs` + Firebase Auth/Firestore Emulators):
 *   $env:BACKEND_API_URL="http://127.0.0.1:8787"
 *   $env:QUIZ_ID="<quiz-id>"
 *   $env:TEST_TOKENS_JSON='["<idToken1>", ...]'
 *   node scripts/load-test-50-quiz-students.mjs
 */

import process from "node:process";

const BACKEND_API_URL = (process.env.BACKEND_API_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
const QUIZ_ID = process.env.QUIZ_ID || "";
const TOKENS = process.env.TEST_TOKENS_JSON ? JSON.parse(process.env.TEST_TOKENS_JSON) : [];

if (!QUIZ_ID || !Array.isArray(TOKENS) || TOKENS.length === 0) {
  console.error("Set QUIZ_ID and TEST_TOKENS_JSON (array of Firebase ID tokens) before running.");
  process.exit(1);
}

async function submitForStudent(token, idx) {
  const clientSubmissionId = `loadtest-${QUIZ_ID}-${idx}-${Date.now()}`;
  const start = performance.now();
  const res = await fetch(`${BACKEND_API_URL}/api/submitQuizAttempt`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      quiz_id: QUIZ_ID,
      answers: {},
      time_spent_seconds: 60 + idx,
      is_practice: false,
      client_submission_id: clientSubmissionId,
    }),
  });
  const durationMs = Math.round(performance.now() - start);
  const body = await res.json().catch(() => ({}));
  return { idx, status: res.status, durationMs, attemptId: body?.data?.attempt_id || null, error: body?.error || null };
}

async function main() {
  console.log(`[Load Test] Firing ${TOKENS.length} simultaneous quiz submissions to ${BACKEND_API_URL}...`);
  const results = await Promise.all(TOKENS.map((tok, i) => submitForStudent(tok, i + 1)));
  const ok = results.filter((r) => r.status === 200);
  const failed = results.filter((r) => r.status !== 200);
  const maxMs = Math.max(...results.map((r) => r.durationMs));
  console.log(JSON.stringify({ total: results.length, succeeded: ok.length, failed: failed.length, maxDurationMs: maxMs, failures: failed }, null, 2));
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
