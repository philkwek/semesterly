// Lazy Firebase initialisation. Safe to import on the server: nothing runs at
// module top level and no browser globals are touched until getFirebase() is called.

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from "firebase/firestore";

interface FirebaseConfig {
  apiKey: string | undefined;
  authDomain: string | undefined;
  projectId: string | undefined;
  storageBucket: string | undefined;
  messagingSenderId: string | undefined;
  appId: string | undefined;
}

export interface FirebaseModules {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

function readConfig(): FirebaseConfig {
  // Static property access so Next.js can inline NEXT_PUBLIC_* at build time.
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
}

function nonEmpty(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** True when the four required Firebase web config vars are present. */
export function isFirebaseConfigured(): boolean {
  const cfg = readConfig();
  return (
    nonEmpty(cfg.apiKey) &&
    nonEmpty(cfg.authDomain) &&
    nonEmpty(cfg.projectId) &&
    nonEmpty(cfg.appId)
  );
}

let cached: FirebaseModules | null = null;

/**
 * Returns the singleton Firebase app/auth/firestore trio.
 * Only call when isFirebaseConfigured() is true.
 */
export function getFirebase(): FirebaseModules {
  if (cached) return cached;

  const cfg = readConfig();
  if (
    !nonEmpty(cfg.apiKey) ||
    !nonEmpty(cfg.authDomain) ||
    !nonEmpty(cfg.projectId) ||
    !nonEmpty(cfg.appId)
  ) {
    throw new Error(
      "Firebase is not configured. Set NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, NEXT_PUBLIC_FIREBASE_PROJECT_ID and NEXT_PUBLIC_FIREBASE_APP_ID.",
    );
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(cfg);
  const auth = getAuth(app);

  let db: Firestore;
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentSingleTabManager({ forceOwnership: true }),
      }),
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    // Already initialised (e.g. by a previous call before this module reloaded).
    db = getFirestore(app);
  }

  cached = { app, auth, db };
  return cached;
}
