import * as admin from "firebase-admin";
import { HttpsError, CallableRequest } from "firebase-functions/v2/https";

if (!admin.apps.length) {
  admin.initializeApp();
}

export const db = admin.firestore();
export const auth = admin.auth();
export const storage = admin.storage();

export type AppRole = "admin" | "sub_admin" | "student";

export async function requireAuthenticated(
  request: CallableRequest<unknown>,
): Promise<{ uid: string; role: AppRole | null }> {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Authentication is required.");
  }
  const uid = request.auth.uid;
  const tokenRole = request.auth.token.role as AppRole | undefined;
  if (tokenRole) {
    return { uid, role: tokenRole };
  }
  const roleDoc = await db.collection("user_roles").doc(uid).get();
  const role = (roleDoc.data()?.role as AppRole | undefined) ?? null;
  return { uid, role };
}

export async function requireAdmin(
  request: CallableRequest<unknown>,
): Promise<string> {
  const { uid, role } = await requireAuthenticated(request);
  if (role !== "admin") {
    throw new HttpsError("permission-denied", "Only Admin users can perform this action.");
  }
  return uid;
}

export async function requireFormsAdmin(
  request: CallableRequest<unknown>,
): Promise<string> {
  const { uid, role } = await requireAuthenticated(request);
  if (role === "admin") return uid;
  const faDoc = await db.collection("form_admins").doc(uid).get();
  if (!faDoc.exists) {
    throw new HttpsError("permission-denied", "Forms administrator privileges required.");
  }
  return uid;
}
