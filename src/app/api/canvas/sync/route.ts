// POST /api/canvas/sync
// Pulls courses, assignments (and optionally calendar events) from Canvas on
// behalf of the browser. Keeps the Canvas token on the server side and avoids
// CORS issues.

import {
  CanvasClient,
  CanvasError,
  type CanvasErrorCode,
} from "@/lib/server/canvasClient";

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported (and would fail the build).
// POST handlers are never cached; we still send Cache-Control: no-store below.

interface SyncRequest {
  baseUrl: string;
  token: string;
  includeEvents: boolean;
  start?: string;
  end?: string;
  includeAnnouncements: boolean;
  announcementsSince?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T[\d:.+-]+Z?)?$/;

function json(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function errorResponse(status: number, error: string, message: string): Response {
  return json({ error, message }, status);
}

function statusForSyncError(code: CanvasErrorCode): number {
  switch (code) {
    case "invalid_url":
      return 400;
    case "unauthorized":
      return 401;
    default:
      return 502;
  }
}

function readString(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

function parseBody(raw: unknown): { input: SyncRequest } | { error: string; message: string } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { error: "invalid_input", message: "Request body must be a JSON object" };
  }
  const record = raw as Record<string, unknown>;

  const baseUrl = readString(record, "baseUrl");
  const token = readString(record, "token");
  if (!baseUrl || !token) {
    return { error: "invalid_input", message: "baseUrl and token are required" };
  }

  let includeEvents = false;
  if (record.includeEvents !== undefined) {
    if (typeof record.includeEvents !== "boolean") {
      return { error: "invalid_input", message: "includeEvents must be a boolean" };
    }
    includeEvents = record.includeEvents;
  }

  let start: string | undefined;
  let end: string | undefined;
  if (record.start !== undefined && record.start !== null) {
    if (typeof record.start !== "string" || !isValidDate(record.start.trim())) {
      return { error: "invalid_input", message: "start must be an ISO date (YYYY-MM-DD)" };
    }
    start = record.start.trim();
  }
  if (record.end !== undefined && record.end !== null) {
    if (typeof record.end !== "string" || !isValidDate(record.end.trim())) {
      return { error: "invalid_input", message: "end must be an ISO date (YYYY-MM-DD)" };
    }
    end = record.end.trim();
  }
  if (start && end && Date.parse(start) > Date.parse(end)) {
    return { error: "invalid_input", message: "start must not be after end" };
  }

  let includeAnnouncements = false;
  if (record.includeAnnouncements !== undefined) {
    if (typeof record.includeAnnouncements !== "boolean") {
      return { error: "invalid_input", message: "includeAnnouncements must be a boolean" };
    }
    includeAnnouncements = record.includeAnnouncements;
  }

  let announcementsSince: string | undefined;
  if (record.announcementsSince !== undefined && record.announcementsSince !== null) {
    if (
      typeof record.announcementsSince !== "string" ||
      !isValidDate(record.announcementsSince.trim())
    ) {
      return {
        error: "invalid_input",
        message: "announcementsSince must be an ISO date (YYYY-MM-DD)",
      };
    }
    announcementsSince = record.announcementsSince.trim();
  }

  return {
    input: { baseUrl, token, includeEvents, start, end, includeAnnouncements, announcementsSince },
  };
}

export async function POST(request: Request): Promise<Response> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return errorResponse(400, "invalid_input", "Request body must be valid JSON");
  }

  const parsed = parseBody(raw);
  if ("error" in parsed) {
    return errorResponse(400, parsed.error, parsed.message);
  }
  const { baseUrl, token, includeEvents, start, end, includeAnnouncements, announcementsSince } =
    parsed.input;

  let client: CanvasClient;
  try {
    client = new CanvasClient(baseUrl, token);
  } catch (error) {
    if (error instanceof CanvasError) {
      return errorResponse(statusForSyncError(error.code), error.code, error.message);
    }
    return errorResponse(400, "invalid_url", "Invalid Canvas base URL");
  }

  try {
    const result = await client.sync({
      includeEvents,
      start,
      end,
      includeAnnouncements,
      announcementsSince,
    });
    return json(result, 200);
  } catch (error) {
    if (error instanceof CanvasError) {
      return errorResponse(statusForSyncError(error.code), error.code, error.message);
    }
    return errorResponse(502, "http_error", "Canvas request failed");
  }
}
