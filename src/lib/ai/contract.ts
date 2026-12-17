// Shared contract for AI assist (SoCLaaS gateway): request/response shapes for
// /api/ai/* routes, the DateRef the model returns instead of concrete dates, and
// input limits. Client and server both import this file; keep it free of
// runtime dependencies other than constants.

import type { HHmm, ISODate, ISODateTime, Priority, School, TaskKind, Weekday } from "@/lib/types";

/**
 * A date as the model understood it. The model never computes calendar dates
 * from academic weeks; resolveDateRef() in ./dateRef.ts does that in code.
 * `time` is local 24h "HH:mm"; absent = all-day (stored as 23:59 local).
 */
export type DateRef =
  | { type: "absolute"; date: ISODate; time?: HHmm }
  /** Teaching week 1..teachingWeeks (recess is NOT counted as a teaching week). */
  | { type: "teachingWeek"; week: number; day: Weekday; time?: HHmm }
  /**
   * A non-teaching period. weekOffset 0 = that week, 1 = the week after it
   * (e.g. "the Thursday after recess week" = recess, weekOffset 1, day 4).
   * For "exam", weekOffset 0 = exam week 1. day defaults to 1 (Monday).
   */
  | { type: "special"; period: "recess" | "reading" | "exam"; weekOffset?: number; day?: Weekday; time?: HHmm }
  /**
   * A named weekday from today. next false/absent = the soonest one, today
   * included ("friday", "this fri"); next true = strictly after today, within
   * 7 days ("next tuesday"). Resolved in code, like the quick-add parser.
   */
  | { type: "weekday"; day: Weekday; next?: boolean; time?: HHmm }
  /** Relative to the request's `now` / `today` (e.g. "in 3 days" = 3, "tomorrow" = 1). */
  | { type: "relative"; days: number; time?: HHmm }
  | { type: "unknown" };

/** The semester facts the model needs to express DateRefs (subset of Semester). */
export interface AiSemesterContext {
  name: string;
  school: School;
  /** Monday of teaching week 1. */
  startDate: ISODate;
  teachingWeeks: number;
  /** Recess week comes after this teaching week. 0 = none. */
  recessAfterWeek: number;
  hasReadingWeek: boolean;
  examWeeks: number;
}

export const AI_LIMITS = {
  /** Max characters for one quick-add line. */
  quickAddMaxChars: 500,
  /** Max characters of outline text sent for extraction (one call). */
  outlineMaxChars: 150_000,
  /** Above this, the UI warns that extraction will be slower. */
  outlineWarnChars: 60_000,
  /** Max PDF pages with a text layer per import. */
  maxTextPages: 40,
  /** Max PDF pages sent as images (Qwen VL transcription) per import. */
  maxImagePages: 8,
  /** Max decoded bytes of one page image. */
  maxImageBytes: 1_000_000,
  /** Longest edge, in px, when rendering a PDF page to JPEG. */
  imageMaxEdge: 1024,
  imageJpegQuality: 0.75,
} as const;

/**
 * Placeholder bearer token the app sends in local demo mode (`next dev`
 * without Firebase). The server accepts it only under `next dev` with
 * AI_DEV_BYPASS=1 and a localhost request; everywhere else it is rejected.
 */
export const DEV_BYPASS_TOKEN = "dev-local-bypass";

// ---------- GET /api/ai/status ----------

export interface AiStatusResponse {
  /** true = gateway configured AND this signed-in user is on the allowlist. */
  available: boolean;
}

// ---------- POST /api/ai/quickadd ----------

export interface QuickAddAiRequest {
  text: string;
  modules: { code: string; name: string }[];
  semester: AiSemesterContext | null;
  /** User's current local time with offset, e.g. "2027-01-15T14:03:00+08:00". */
  now: ISODateTime;
}

export interface QuickAddAiResult {
  title: string;
  /** One of the request's module codes, or null. */
  moduleCode: string | null;
  kind: TaskKind;
  priority: Priority;
  date: DateRef;
}

export interface QuickAddAiResponse {
  result: QuickAddAiResult;
}

// ---------- POST /api/ai/transcribe (one PDF page image -> markdown, Qwen VL) ----------

export interface TranscribeRequest {
  /** "data:image/jpeg;base64,..." */
  image: string;
  /** 1-based page number, echoed back. */
  pageNumber: number;
}

export interface TranscribeResponse {
  pageNumber: number;
  /** Faithful markdown transcription of the page (tables kept as markdown tables). */
  markdown: string;
}

// ---------- POST /api/ai/outline (outline text -> deliverables, DeepSeek) ----------

export interface OutlineRequest {
  moduleCode: string;
  moduleName: string;
  semester: AiSemesterContext;
  /** User's local date. */
  today: ISODate;
  /** Pasted text, or PDF text-layer pages + transcriptions, joined with "\n\n--- Page N ---\n\n" markers. */
  text: string;
}

export interface OutlineItem {
  title: string;
  kind: TaskKind;
  /** Percentage of the final grade, if stated (0-100). */
  weightPercent: number | null;
  date: DateRef;
  /** Verbatim snippet (<= 200 chars) from the input that this item came from. */
  sourceQuote: string;
}

export interface OutlineResponse {
  items: OutlineItem[];
}

// ---------- Gateway chat messages (OpenAI-compatible; server side) ----------

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
}

// ---------- Errors (all /api/ai/* routes) ----------

export type AiErrorCode =
  | "unauthorized" // missing/invalid Firebase ID token (401)
  | "forbidden" // signed in but not on the allowlist, or AI not configured (403)
  | "invalid_input" // malformed body (400)
  | "too_large" // over AI_LIMITS (413)
  | "ai_unavailable" // gateway error/timeout or unusable model output after retry (502/503)
  ;

export interface AiErrorResponse {
  error: AiErrorCode;
  message: string;
}
