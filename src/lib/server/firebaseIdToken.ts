// Verifies a Firebase Auth ID token without firebase-admin/auth (see firebaseAdmin.ts
// for why). Firebase's own accounts:lookup endpoint accepts only a valid, unexpired,
// unrevoked ID token for this project, and returns the user it belongs to.

const LOOKUP_URL = "https://identitytoolkit.googleapis.com/v1/accounts:lookup";

/** Returns the uid for a valid ID token; throws for anything else. */
export async function verifyIdToken(
  idToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) throw new Error("NEXT_PUBLIC_FIREBASE_API_KEY is not set");
  if (!idToken) throw new Error("Missing ID token");

  const res = await fetchImpl(`${LOOKUP_URL}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`ID token rejected (${res.status})`);

  const data = (await res.json()) as { users?: { localId?: unknown }[] };
  const uid = data.users?.[0]?.localId;
  if (typeof uid !== "string" || uid.length === 0) throw new Error("ID token has no user");
  return uid;
}
