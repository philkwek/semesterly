// Shared auth/error helpers for /api/ai/* route handlers. Keeps error shapes
// and Cache-Control headers consistent across AI routes.

import { DEV_BYPASS_TOKEN, type AiErrorCode } from "@/lib/ai/contract";
import { AuthUnavailableError, verifyIdToken } from "./firebaseIdToken";
import { isAiConfigured, type LlmEnv } from "./llm";

/** Builds a JSON AI error response with no-store caching. */
export function aiError(code: AiErrorCode, message: string, status: number): Response {
  return Response.json(
    { error: code, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/** Parses the comma-separated AI_ALLOWED_UIDS env var into a set of uids. */
export function allowedUids(env: LlmEnv = process.env): Set<string> {
  const raw = env.AI_ALLOWED_UIDS ?? "";
  const uids = raw
    .split(",")
    .map((uid) => uid.trim())
    .filter((uid) => uid.length > 0);
  return new Set(uids);
}

export interface RequireAiUserDeps {
  verify?: (token: string) => Promise<string>;
  env?: LlmEnv;
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Local demo-mode testing without Firebase sign-in. Needs all of: `next dev`
 * (NODE_ENV development — production builds always set "production"),
 * AI_DEV_BYPASS=1 in the server env, and a request addressed to localhost.
 */
function devBypassAllowed(request: Request, env: LlmEnv): boolean {
  if (env.NODE_ENV !== "development" || env.AI_DEV_BYPASS !== "1") return false;
  try {
    return LOCAL_HOSTS.has(new URL(request.url).hostname);
  } catch {
    return false;
  }
}

/**
 * Requires a valid Firebase ID token from an allowlisted user, with AI configured.
 * Returns the uid on success, a 401/403 Response, or a 503 when sign-in cannot be checked.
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

  if (token === DEV_BYPASS_TOKEN) {
    if (!devBypassAllowed(request, env)) {
      return aiError("unauthorized", "Sign in to use AI assist", 401);
    }
    if (!isAiConfigured(env)) {
      return aiError("forbidden", "AI assist is not available for this account", 403);
    }
    return { uid: "dev-local" };
  }

  let uid: string;
  try {
    uid = await verify(token);
  } catch (error) {
    if (error instanceof AuthUnavailableError) return aiUnavailable();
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
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return aiError("too_large", "Request body is too large", 413);
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return aiError("invalid_input", "Could not read request body", 400);
  }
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
