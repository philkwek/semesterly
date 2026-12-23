// Shared contract for AI assist (SoCLaaS gateway): request/response shapes for
// /api/ai/* routes, the DateRef the model returns instead of concrete dates, and
// input limits. Client and server both import this file; keep it free of
// runtime dependencies other than constants.

import type {
  HHmm,
  ID,
  ISODate,
  ISODateTime,
  LessonType,
  Priority,
  School,
  TaskKind,
  Weekday,
} from "@/lib/types";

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
  /** Longest edge, in px, of a handwritten page; handwriting needs more detail. */
  noteImageMaxEdge: 1600,
  imageJpegQuality: 0.75,
  /** The model writes the whole note out again, so this is bounded by the 60 s route limit. */
  organiseMaxChars: 12_000,
  /** Max characters for one plain-English automation description. */
  ruleMaxChars: 500,
  /** Announcement body sent to the model (plain text). */
  announcementMaxChars: 6000,
  /** Open tasks of the announcement's module sent as candidates for updates. */
  announcementMaxTasks: 40,
  /** New Canvas items sent to the duplicate check per call. */
  similarMaxItems: 20,
  /** Existing tasks sent to the duplicate check per call. */
  similarMaxTasks: 40,
  /** Canvas descriptions summarised per call. */
  summaryMaxItems: 5,
  /**
   * Safety ceiling for one Canvas description, far above any real one. It keeps
   * a pending item under Firestore's 1 MiB document limit.
   */
  summaryMaxChars: 100_000,
  /** Descriptions share a call up to this many characters; a longer one goes alone. */
  summaryBatchChars: 20_000,
  /** Announcements analysed per Canvas sync; the rest wait for the next sync. */
  announcementsPerSync: 6,
  /** Seen announcement ids kept in settings. */
  seenAnnouncementsMax: 2000,
  /** Pending suggestions kept in the inbox. */
  inboxMax: 30,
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
  /** What the page is; picks the prompt. Absent = "outline". */
  source?: "outline" | "handwriting";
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

// ---------- POST /api/ai/rule (plain English -> automation rule, DeepSeek) ----------

/** One weekly class from the timetable, as the model sees it. */
export interface RuleClassSlotContext {
  moduleCode: string;
  lessonType: LessonType;
  day: Weekday;
  start: HHmm;
  end: HHmm;
  /** Teaching weeks the class runs. */
  weeks: number[];
}

export interface RuleAiRequest {
  text: string;
  modules: { code: string; name: string }[];
  classSlots: RuleClassSlotContext[];
  semester: AiSemesterContext;
}

/**
 * When the generated tasks fall due. "relativeToClass" anchors to the
 * module's classes of that lesson type: offsetDays -1 = the day before each
 * class, 0 = the class day. Code turns it into weekdays (and weeks) from the
 * timetable; the model never does.
 */
export type RuleSchedule =
  | { type: "days"; days: Weekday[] }
  | { type: "relativeToClass"; lessonType: LessonType; offsetDays: number };

export interface RuleAiResult {
  /** One of the request's module codes, or null. */
  moduleCode: string | null;
  /** Tokens allowed: {module} {code} {week} {date} {n}. */
  titleTemplate: string;
  kind: TaskKind;
  priority: Priority;
  notes: string;
  /** Teaching weeks; null = default (the class's weeks, or every teaching week). */
  weeks: number[] | null;
  /** null = default (the class start time for relativeToClass, else 23:59). */
  dueTime: HHmm | null;
  schedule: RuleSchedule;
}

export interface RuleAiResponse {
  result: RuleAiResult;
}

// ---------- Phase 3: Canvas announcement watcher (POST /api/ai/announcement) ----------

export interface AnnouncementTaskContext {
  id: ID;
  title: string;
  kind: TaskKind;
  /** Current due date/time, or null when the task has none. */
  due: ISODateTime | null;
}

export interface AnnouncementAiRequest {
  announcement: {
    title: string;
    /** Plain text (HTML stripped), cut to AI_LIMITS.announcementMaxChars. */
    message: string;
    postedAt: ISODateTime;
  };
  /** Module the announcement's course maps to, e.g. "CS2040S"; null if unmapped. */
  moduleCode: string | null;
  /** Open tasks of that module (at most AI_LIMITS.announcementMaxTasks). */
  tasks: AnnouncementTaskContext[];
  semester: AiSemesterContext | null;
  now: ISODateTime;
}

/**
 * A change the announcement states. The model only reports what the text says;
 * dates stay DateRefs and are resolved in code. `quote` is the exact sentence
 * (at most 200 chars) that supports the change.
 */
export type AnnouncementChange =
  | {
      type: "update";
      /** Must be one of the request's task ids. */
      taskId: ID;
      newDate: DateRef;
      /** Short human summary, e.g. "Deadline extended". */
      reason: string;
      quote: string;
    }
  | {
      type: "create";
      title: string;
      kind: TaskKind;
      date: DateRef;
      quote: string;
    };

export interface AnnouncementAiResponse {
  /** Empty when the announcement changes nothing. At most 5. */
  changes: AnnouncementChange[];
}

// ---------- Duplicate check for pending Canvas items (POST /api/ai/similar) ----------

export interface SimilarAiRequest {
  /** Module code of the items' module, or null when unknown. */
  moduleCode: string | null;
  /** New Canvas items to compare (at most AI_LIMITS.similarMaxItems). */
  items: AnnouncementTaskContext[];
  /** Existing tasks to compare against (at most AI_LIMITS.similarMaxTasks). */
  tasks: AnnouncementTaskContext[];
}

export interface SimilarAiResponse {
  /** Pairs of item and existing task that are probably the same work. At most one per item. */
  matches: { itemId: ID; taskId: ID }[];
}

// ---------- Canvas description summaries (POST /api/ai/summary) ----------

export interface SummaryAiItem {
  id: ID;
  title: string;
  /** Plain text. */
  description: string;
}

export interface SummaryAiRequest {
  /** At most AI_LIMITS.summaryMaxItems. */
  items: SummaryAiItem[];
}

export interface SummaryAiResponse {
  /** `points` is empty when a description has nothing useful. */
  summaries: { itemId: ID; points: string[] }[];
}

// ---------- Organise a note (POST /api/ai/organise) ----------

export interface OrganiseRequest {
  /** Context for the model only; may be blank. */
  title: string;
  /** Markdown, at most AI_LIMITS.organiseMaxChars. */
  body: string;
}

export interface OrganiseResponse {
  /** The same words as the request body, restructured. */
  markdown: string;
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
