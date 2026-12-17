// Shared auth/error helpers for /api/ai/* route handlers. Keeps error shapes
// and Cache-Control headers consistent across AI routes.

import type { AiErrorCode } from "@/lib/ai/contract";
import { verifyIdToken } from "./firebaseIdToken";
import { isAiConfigured } from "./llm";

/** Builds a JSON AI error response with no-store caching. */
export function aiError(code: AiErrorCode, message: string, status: number): Response {
  return Response.json(
    { error: code, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/** Env map used by AI routes; accepts process.env or a plain test object. */
export type AiGuardEnv = Record<string, string | undefined>;

/** Parses the comma-separated AI_ALLOWED_UIDS env var into a set of uids. */
export function allowedUids(env: AiGuardEnv = process.env): Set<string> {
  const raw = env.AI_ALLOWED_UIDS ?? "";
  const uids = raw
    .split(",")
    .map((uid) => uid.trim())
    .filter((uid) => uid.length > 0);
  return new Set(uids);
}

export interface RequireAiUserDeps {
  verify?: (token: string) => Promise<string>;
  env?: AiGuardEnv;
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Requires a valid Firebase ID token from an allowlisted user, with AI configured.
 * Returns the uid on success, or a 401/403 Response.
 */
export async function requireAiUser(
  request: Request,
  deps: RequireAiUserDeps = {},
): Promise<{ uid: string } | Response> {
  const verify = deps.verify ?? verifyIdToken;
  const env = deps.env ?? process.env;

  const token = bearerToken(request);
  if (!token) {
    return aiError("unauthorized", "Sign in to use AI assist", 401);
  }

  let uid: string;
  try {
    uid = await verify(token);
  } catch {
    return aiError("unauthorized", "Invalid or expired sign-in token", 401);
  }

  if (!isAiConfigured(env) || !allowedUids(env).has(uid)) {
    return aiError("forbidden", "AI assist is not available for this account", 403);
  }

  return { uid };
}

/**
 * Reads the request body as text, enforcing a decoded byte limit.
 * Returns `{ body }` with parsed JSON, or a 413/400 Response.
 */
export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<{ body: unknown } | Response> {
  const text = await request.text();
  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > maxBytes) {
    return aiError("too_large", "Request body is too large", 413);
  }

  try {
    return { body: JSON.parse(text) as unknown };
  } catch {
    return aiError("invalid_input", "Request body must be valid JSON", 400);
  }
}

/** Standard 503 response when the gateway fails or is temporarily unavailable. */
export function aiUnavailable(): Response {
  return aiError("ai_unavailable", "AI is unavailable right now. Try again later.", 503);
}
