/**
 * Separate Vercel Backend Serverless Function catch-all adapter: /api/[action]
 * Initializes Firebase Admin directly from server-side environment variables
 * and delegates all API actions to `backend/server/skillnovaApi.mjs`.
 */

import { initializeApp, getApps, cert, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { createSkillNovaApi } from "../server/skillnovaApi.mjs";

let cachedApi = null;

async function getDefaultApi() {
  if (cachedApi) return cachedApi;
  if (!getApps().length) {
    const projectId = process.env.FIREBASE_PROJECT_ID || "skillnova-8c019";
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      initializeApp({
        credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)),
        projectId,
      });
    } else if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      initializeApp({ projectId });
    } else {
      initializeApp({
        credential: applicationDefault(),
        projectId,
      });
    }
  }
  cachedApi = createSkillNovaApi({
    auth: getAuth(),
    db: getFirestore(),
    FieldValue,
    env: process.env,
  });
  return cachedApi;
}

export function createVercelHandler(getApiFn = getDefaultApi) {
  return async function handler(req, res) {
    const action = Array.isArray(req.query?.action)
      ? req.query.action[0]
      : String(req.query?.action || "").replace(/^\/+/, "");
    const method = req.method || "GET";

    if (method === "GET" && (action === "" || action === "root")) {
      res.status(200).json({ ok: true, service: "Skill Nova Backend", health: "/api/health" });
      return;
    }

    let body = {};
    if (typeof req.body === "string") {
      if (req.body.trim()) {
        try {
          body = JSON.parse(req.body);
        } catch {
          res.status(400).json({ error: { code: "invalid-json", message: "Invalid JSON body." } });
          return;
        }
      }
    } else if (req.body && typeof req.body === "object") {
      body = req.body;
    }

    const api = await getApiFn();
    const result = await api.dispatch({
      method: req.method || "GET",
      action,
      headers: req.headers || {},
      body,
    });

    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    if (result.body === null) {
      res.status(result.status).end();
      return;
    }
    res.status(result.status).json(result.body);
  };
}

export default createVercelHandler();
