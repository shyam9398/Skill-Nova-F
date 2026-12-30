import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  where,
  writeBatch,
  type QueryConstraint,
  Timestamp,
} from "firebase/firestore";
import { auth, db } from "./firebaseClient";

export function stripUndefined<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (value instanceof Date || value instanceof Timestamp) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function normalizeTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === "string") return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object" && val !== null && "toDate" in val && typeof (val as { toDate: () => Date }).toDate === "function") {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return String(val);
}

export async function fetchCollection<T = Record<string, any>>(
  collectionName: string,
  ...constraints: QueryConstraint[]
): Promise<T[]> {
  const ref = collection(db, collectionName);
  const q = constraints.length > 0 ? query(ref, ...constraints) : ref;
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({
    id: d.id,
    ...d.data(),
  })) as T[];
}

export async function fetchDocById<T = Record<string, any>>(
  collectionName: string,
  id: string
): Promise<T | null> {
  if (!id) return null;
  const snap = await getDoc(doc(db, collectionName, id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as T;
}

export async function upsertDoc(
  collectionName: string,
  id: string,
  data: Record<string, any>
): Promise<void> {
  const clean = stripUndefined(data);
  await setDoc(doc(db, collectionName, id), clean, { merge: true });
}

export async function insertDocWithId(
  collectionName: string,
  id: string,
  data: Record<string, any>
): Promise<void> {
  const clean = stripUndefined(data);
  await setDoc(doc(db, collectionName, id), clean);
}

export async function insertDocAutoId(
  collectionName: string,
  data: Record<string, any>
): Promise<string> {
  const clean = stripUndefined(data);
  const ref = await addDoc(collection(db, collectionName), clean);
  return ref.id;
}

export async function updateDocById(
  collectionName: string,
  id: string,
  data: Record<string, any>
): Promise<void> {
  const clean = stripUndefined(data);
  await updateDoc(doc(db, collectionName, id), clean);
}

export async function deleteDocById(
  collectionName: string,
  id: string
): Promise<void> {
  if (!id) return;
  await deleteDoc(doc(db, collectionName, id));
}

export async function deleteWhere(
  collectionName: string,
  field: string,
  value: unknown
): Promise<number> {
  const q = query(collection(db, collectionName), where(field, "==", value));
  const snap = await getDocs(q);
  if (snap.empty) return 0;

  let deleted = 0;
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db);
    const slice = snap.docs.slice(i, i + 400);
    for (const d of slice) {
      batch.delete(d.ref);
      deleted += 1;
    }
    await batch.commit();
  }
  return deleted;
}

export async function callCloudFunction<TReq = unknown, TRes = any>(
  name: string,
  payload?: TReq
): Promise<TRes> {
  const env = typeof import.meta !== "undefined" ? import.meta.env : ({} as Record<string, string | undefined>);
  const rawBackendUrl = String(env?.VITE_BACKEND_API_URL || "").trim();
  const isLocalHost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
  const backendUrl = rawBackendUrl === "/" ? "" : rawBackendUrl.replace(/\/+$/, "");

  if (!rawBackendUrl && isLocalHost) {
    throw new Error(
      `Backend API URL (VITE_BACKEND_API_URL) is not configured for "${name}". Set VITE_BACKEND_API_URL=http://127.0.0.1:8787 locally or "/" on Vercel.`,
    );
  }

  const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const res = await fetch(`${backendUrl}/api/${encodeURIComponent(name)}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload ?? {}),
  });
  const text = await res.text();
  let parsed: any = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = {};
  }
  if (!res.ok) {
    const msg = parsed?.error?.message || parsed?.message || `Backend API ${name} failed (${res.status})`;
    throw new Error(msg);
  }
  return (parsed?.data !== undefined ? parsed.data : parsed) as TRes;
}
