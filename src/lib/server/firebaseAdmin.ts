// Server-side Firebase Admin singleton. Nothing here touches env at module
// load time so route handlers can be imported in tests and during builds
// without credentials present.
//
// Deliberately no firebase-admin/auth: it pulls in jwks-rsa, which require()s the
// ESM-only jose and crashes on Vercel's runtime. ID tokens are verified with
// verifyIdToken() in ./firebaseIdToken.ts instead.

import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export interface AdminServices {
  db: Firestore;
}

export function isAdminConfigured(): boolean {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  return typeof raw === "string" && raw.trim().length > 0;
}

let cached: AdminServices | null = null;

function parseServiceAccount(raw: string): ServiceAccount {
  let parsed: unknown;
  try {
    const json = Buffer.from(raw.trim(), "base64").toString("utf8");
    parsed = JSON.parse(json);
  } catch {
    throw new Error(
      "Firebase Admin is not configured: FIREBASE_SERVICE_ACCOUNT_BASE64 is not valid base64-encoded JSON.",
    );
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      "Firebase Admin is not configured: FIREBASE_SERVICE_ACCOUNT_BASE64 must decode to a service account JSON object.",
    );
  }
  return parsed as ServiceAccount;
}

export function getAdmin(): AdminServices {
  if (cached) return cached;

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error(
      "Firebase Admin is not configured: set FIREBASE_SERVICE_ACCOUNT_BASE64 to the base64-encoded service account JSON.",
    );
  }

  let app: App;
  if (getApps().length > 0) {
    app = getApp();
  } else {
    app = initializeApp({ credential: cert(parseServiceAccount(raw)) });
  }

  cached = { db: getFirestore(app) };
  return cached;
}
