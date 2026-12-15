// POST /api/canvas/verify
// Verifies a Canvas base URL + access token from the server (avoids browser
// CORS and keeps the token away from third-party origins). The token is never
// logged or echoed back.

import { CanvasClient, CanvasError, type CanvasErrorCode } from "@/lib/server/canvasClient";

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported (and would fail the build).
// POST handlers are never cached; we still send Cache-Control: no-store below.

interface VerifyRequest {
  baseUrl: string;
  token: string;
}

function json(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function errorResponse(status: number, error: string, message: string): Response {
  return json({ ok: false, error, message }, status);
}

function statusForVerifyError(code: CanvasErrorCode): number {
  switch (code) {
    case "invalid_url":
      return 400;
    case "unauthorized":
      return 401;
    case "forbidden":
      return 403;
    case "not_found":
      return 404;
    default:
      return 502;
  }
}

function readString(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function parseBody(raw: unknown): VerifyRequest | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const baseUrl = readString(record, "baseUrl");
  const token = readString(record, "token");
  if (!baseUrl || !token) return null;
  return { baseUrl, token };
}

export async function POST(request: Request): Promise<Response> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return errorResponse(400, "invalid_input", "Request body must be valid JSON");
  }

  const input = parseBody(raw);
  if (!input) {
    return errorResponse(400, "invalid_input", "baseUrl and token are required");
  }

  let client: CanvasClient;
  try {
    client = new CanvasClient(input.baseUrl, input.token);
  } catch (error) {
    if (error instanceof CanvasError) {
      return errorResponse(statusForVerifyError(error.code), error.code, error.message);
    }
    return errorResponse(400, "invalid_url", "Invalid Canvas base URL");
  }

  try {
    const user = await client.getSelf();
    return json({ ok: true, user: { name: user.name } }, 200);
  } catch (error) {
    if (error instanceof CanvasError) {
      return errorResponse(statusForVerifyError(error.code), error.code, error.message);
    }
    return errorResponse(502, "http_error", "Canvas request failed");
  }
}
