#!/usr/bin/env node
/**
 * Local & Render-compatible Node.js HTTP server for SkillNova Spark Backend API.
 * Never logs or exposes Firebase Admin private keys.
 */

import http from "node:http";
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, getApps, cert, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { createSkillNovaApi } from "./skillnovaApi.mjs";

const DEFAULT_PORT = Number(process.env.PORT || 8787);
const DEFAULT_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "skillnova-8c019";

export async function startServer({
  port = DEFAULT_PORT,
  projectId = DEFAULT_PROJECT_ID,
} = {}) {
  if (!getApps().length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      initializeApp({
        credential: cert(sa),
        projectId,
      });
    } else if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      // Offline Firebase Emulator mode — never uses production credentials
      initializeApp({ projectId });
    } else {
      initializeApp({
        credential: applicationDefault(),
        projectId,
      });
    }
  }

  const api = createSkillNovaApi({
    auth: getAuth(),
    db: getFirestore(),
    FieldValue,
    env: process.env,
  });

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const action = urlObj.pathname.replace(/^\/api\/?/, "").replace(/^\/+/, "");

    let rawBody = "";
    for await (const chunk of req) {
      rawBody += chunk;
      if (rawBody.length > 2 * 1024 * 1024) {
        res.writeHead(413, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { code: "payload-too-large", message: "Payload too large" } }));
        return;
      }
    }

    let parsedBody = {};
    if (rawBody.trim()) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { code: "invalid-json", message: "Invalid JSON body" } }));
        return;
      }
    }

    const result = await api.dispatch({
      method: req.method || "GET",
      action,
      headers: req.headers,
      body: parsedBody,
    });

    res.writeHead(result.status, {
      ...result.headers,
      "Content-Type": "application/json",
    });
    res.end(result.body === null ? "" : JSON.stringify(result.body));
  });

  await new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      console.log(`[SkillNova External API] Listening on http://127.0.0.1:${port}/api (project=${projectId})`);
      resolve();
    });
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch((err) => {
    console.error("[SkillNova External API] Failed to start:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
