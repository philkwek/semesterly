// Browser-side fetch helpers for /api/ai/* routes. The SoCLaaS gateway key
// never reaches the browser: every request carries only the signed-in user's
// Firebase ID token as a Bearer credential.

import { isLocalDemoMode } from "@/data/demoSeed";
import { getFirebase, isFirebaseConfigured } from "@/lib/firebase";
import { DEV_BYPASS_TOKEN, type AiErrorCode, type AiErrorResponse, type AiStatusResponse } from "./contract";

export type AiClientErrorCode = AiErrorCode | "network" | "not_signed_in";

const FRIENDLY_MESSAGES: Record<AiClientErrorCode, string> = {
  too_large: "That's too much text or too many pages for one import.",
  ai_unavailable: "AI is unavailable right now. You can still add things manually.",
  network: "AI is unavailable right now. You can still add things manually.",
  forbidden: "AI assist isn't enabled for your account.",
  unauthorized: "Sign in again to use AI assist.",
  not_signed_in: "Sign in again to use AI assist.",
  invalid_input: "Something went wrong with that request.",
};

/** Error raised by the browser-side AI client; carries a stable `code`. */
export class AiClientError extends Error {
  readonly code: AiClientErrorCode;

  constructor(code: AiClientErrorCode, message?: string) {
    super(message ?? FRIENDLY_MESSAGES[code]);
    this.name = "AiClientError";
    this.code = code;
  }
}

export type TokenGetter = () => Promise<string | null>;

/** Returns the signed-in user's Firebase ID token, or null when unavailable. Throws if a refresh fails. */
export async function defaultTokenGetter(): Promise<string | null> {
  // Local demo mode under `next dev`: the server honours this only with
  // AI_DEV_BYPASS=1 (see aiGuard.devBypassAllowed); otherwise AI stays hidden.
  if (isLocalDemoMode()) return DEV_BYPASS_TOKEN;
  if (!isFirebaseConfigured()) return null;
  const user = getFirebase().auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export interface AiPostOptions {
  signal?: AbortSignal;
  getToken?: TokenGetter;
  fetchImpl?: typeof fetch;
}

export interface FetchAiStatusOptions {
  getToken?: TokenGetter;
  fetchImpl?: typeof fetch;
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

function isAiErrorCode(value: unknown): value is AiErrorCode {
  return (
    value === "unauthorized" ||
    value === "forbidden" ||
    value === "invalid_input" ||
    value === "too_large" ||
    value === "ai_unavailable"
  );
}

function parseErrorResponse(raw: unknown): AiErrorResponse | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as { error?: unknown; message?: unknown };
  if (!isAiErrorCode(record.error)) return null;
  return {
    error: record.error,
    message:
      typeof record.message === "string" && record.message.trim().length > 0
        ? record.message
        : FRIENDLY_MESSAGES[record.error],
  };
}

/**
 * POSTs JSON to an /api/ai/* route with the user's ID token. Throws
 * AiClientError for auth, HTTP and network failures; AbortError is rethrown
 * untouched so callers can distinguish cancellation.
 */
export async function aiPost<TReq, TRes>(
  path: string,
  body: TReq,
  opts: AiPostOptions = {},
): Promise<TRes> {
  const getToken = opts.getToken ?? defaultTokenGetter;
  const fetchImpl = opts.fetchImpl ?? fetch;

  let token: string | null;
  try {
    token = await getToken();
  } catch {
    throw new AiClientError("network");
  }
  if (!token) throw new AiClientError("not_signed_in");

  let response: Response;
  try {
    response = await fetchImpl(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new AiClientError("network");
  }

  let raw: unknown = null;
  try {
    raw = await response.json();
  } catch (error) {
    if (isAbortError(error)) throw error;
    if (response.ok) throw new AiClientError("ai_unavailable");
    raw = null;
  }

  if (!response.ok) {
    const parsed = parseErrorResponse(raw);
    if (parsed) throw new AiClientError(parsed.error, parsed.message);
    throw new AiClientError("ai_unavailable");
  }

  return raw as TRes;
}

/**
 * GETs /api/ai/status to check whether the current user may use AI assist.
 * Returns null on token refresh, network and 5xx failures so callers can avoid
 * caching temporary outages; missing token, 4xx, or malformed JSON returns false.
 */
export async function fetchAiStatus(opts: FetchAiStatusOptions = {}): Promise<boolean | null> {
  const getToken = opts.getToken ?? defaultTokenGetter;
  const fetchImpl = opts.fetchImpl ?? fetch;
  try {
    const token = await getToken();
    if (!token) return false;
    const response = await fetchImpl("/api/ai/status", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status >= 500) return null;
    if (!response.ok) return false;
    const raw: unknown = await response.json();
    if (typeof raw !== "object" || raw === null) return false;
    return (raw as AiStatusResponse).available === true;
  } catch {
    return null;
  }
}

/** Maps an AI error (or any error with a known `code`) to friendly UI text. */
export function aiErrorMessage(err: unknown): string {
  const code = extractCode(err);
  if (code !== null) return FRIENDLY_MESSAGES[code];
  return "Something went wrong. Please try again.";
}

function extractCode(err: unknown): AiClientErrorCode | null {
  if (err instanceof AiClientError) return err.code;
  if (typeof err === "object" && err !== null && "code" in err) {
    const value = (err as { code?: unknown }).code;
    if (typeof value === "string" && Object.hasOwn(FRIENDLY_MESSAGES, value)) {
      return value as AiClientErrorCode;
    }
  }
  return null;
}
