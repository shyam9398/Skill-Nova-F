import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAnalytics, type Analytics } from "firebase/analytics";
import { getAuth, connectAuthEmulator, type Auth } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, type Firestore } from "firebase/firestore";
import { getStorage, connectStorageEmulator, type FirebaseStorage } from "firebase/storage";
import { getFunctions, connectFunctionsEmulator, type Functions } from "firebase/functions";

const env = typeof import.meta !== "undefined" ? import.meta.env : ({} as Record<string, string | undefined>);

export const firebaseConfig = {
  apiKey: env?.VITE_FIREBASE_API_KEY || "AIzaSyCyouVdMtRSsfy3vGa0SIfpUAFsh1Mtkjw",
  authDomain: env?.VITE_FIREBASE_AUTH_DOMAIN || "skillnova-8c019.firebaseapp.com",
  databaseURL: env?.VITE_FIREBASE_DATABASE_URL || "https://skillnova-8c019-default-rtdb.firebaseio.com",
  projectId: env?.VITE_FIREBASE_PROJECT_ID || "skillnova-8c019",
  storageBucket: env?.VITE_FIREBASE_STORAGE_BUCKET || "skillnova-8c019.firebasestorage.app",
  messagingSenderId: env?.VITE_FIREBASE_MESSAGING_SENDER_ID || "750866835072",
  appId: env?.VITE_FIREBASE_APP_ID || "1:750866835072:web:855245e1dc6b62d4546865",
  measurementId: env?.VITE_FIREBASE_MEASUREMENT_ID || "G-61BYXK2RXR",
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

export const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db: Firestore = getFirestore(app);
export const storage: FirebaseStorage = getStorage(app);
export const functions: Functions = getFunctions(app);

let analyticsInstance: Analytics | null = null;
if (typeof window !== "undefined" && firebaseConfig.measurementId) {
  try {
    analyticsInstance = getAnalytics(app);
  } catch {
    analyticsInstance = null;
  }
}
export const analytics = analyticsInstance;

let emulatorsConnected = false;
if (env?.VITE_USE_FIREBASE_EMULATORS === "true" && !emulatorsConnected) {
  emulatorsConnected = true;
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
}

export default app;
