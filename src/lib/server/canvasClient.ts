// Server-side Canvas LMS client. Runs only on the server so the browser never
// talks to Canvas directly (no CORS) and the access token never leaves our
// route handlers except in the Authorization header to Canvas itself.

import { AI_LIMITS } from "@/lib/ai/contract";
import type {
  CanvasAnnouncementDTO,
  CanvasAssignmentDTO,
  CanvasCourseDTO,
  CanvasEventDTO,
  CanvasSyncResponse,
} from "@/lib/types";
import { htmlToText } from "./html";

export type CanvasErrorCode =
  | "invalid_url"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "http_error"
  | "network"
  | "bad_response";

export class CanvasError extends Error {
  readonly code: CanvasErrorCode;
  readonly status?: number;

  constructor(code: CanvasErrorCode, message?: string, status?: number) {
    super(message ?? code);
    this.name = "CanvasError";
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_PAGES = 20;
const PER_PAGE = 100;
const ASSIGNMENT_CONCURRENCY = 4;
const EVENT_CONTEXT_CHUNK_SIZE = 10;
const ANNOUNCEMENT_CONTEXT_CHUNK_SIZE = 10;
const DEFAULT_EVENT_RANGE_DAYS = 180;
const DEFAULT_ANNOUNCEMENT_SINCE_DAYS = 30;
const ANNOUNCEMENT_MESSAGE_MAX_CHARS = 6000;

const SUBMITTED_STATES = new Set(["submitted", "graded", "pending_review"]);

export interface CanvasSyncOptions {
  includeEvents?: boolean;
  start?: string;
  end?: string;
  includeAnnouncements?: boolean;
  announcementsSince?: string;
}

export interface CanvasSelf {
  id: number;
  name: string;
}

/** Accepts https URLs only, returning the origin (no path, query or slash). */
export function normaliseBaseUrl(url: string): string {
  if (typeof url !== "string") {
    throw new CanvasError("invalid_url", "Canvas base URL is required");
  }
  const trimmed = url.trim();
  if (trimmed.length === 0) {
    throw new CanvasError("invalid_url", "Canvas base URL is required");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new CanvasError("invalid_url", "Canvas base URL is not a valid URL");
  }

  if (parsed.protocol !== "https:") {
    throw new CanvasError("invalid_url", "Canvas base URL must use https");
  }
  if (parsed.username || parsed.password) {
    throw new CanvasError("invalid_url", "Canvas base URL must not contain credentials");
  }
  if (!isValidHostname(parsed.hostname)) {
    throw new CanvasError("invalid_url", "Canvas base URL has an invalid host");
  }

  return parsed.origin;
}

function isValidHostname(hostname: string): boolean {
  if (!hostname || hostname.length > 253 || !hostname.includes(".")) return false;
  // Reject bare IPv4 literals (e.g. http://127.0.0.1) as "obviously invalid".
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return false;
  return hostname.split(".").every(
    (label) =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
  );
}

const MODULE_CODE_RE =
  /(?:^|[^A-Za-z0-9])((?:[A-Z]{2,4}-)?(?!AY\d)[A-Z]{2,4}\d{4}[A-Z]{0,2})(?=$|[^A-Za-z0-9])/i;

/**
 * Extract an NUS/NTU/SMU-style module code (e.g. CS2040S, COR-IS1702,
 * ACC1701X, IT2900) from free text. Returns the uppercase code or null.
 */
export function extractCode(text: string | null | undefined): string | null {
  if (typeof text !== "string" || text.length === 0) return null;
  const match = MODULE_CODE_RE.exec(text);
  return match ? match[1].toUpperCase() : null;
}

type QueryPair = [string, string];

interface RawCourse {
  id?: number | string;
  name?: string | null;
  course_code?: string | null;
  access_restricted_by_date?: boolean;
}

interface RawSubmission {
  workflow_state?: string | null;
  submitted_at?: string | null;
}

interface RawAssignment {
  id?: number | string;
  name?: string | null;
  description?: string | null;
  due_at?: string | null;
  points_possible?: number | null;
  html_url?: string | null;
  published?: boolean;
  submission_types?: string[] | null;
  submission?: RawSubmission | null;
}

interface RawCalendarEvent {
  id?: string | number;
  context_code?: string | null;
  title?: string | null;
  start_at?: string | null;
  end_at?: string | null;
  all_day?: boolean;
  html_url?: string | null;
}

interface RawAnnouncement {
  id?: string | number | null;
  context_code?: string | null;
  title?: string | null;
  message?: string | null;
  posted_at?: string | null;
  delayed_post_at?: string | null;
  created_at?: string | null;
  html_url?: string | null;
}

function parseNextLink(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  const parts = linkHeader.split(/,(?=\s*<)/);
  for (const part of parts) {
    const match = /<([^>]+)>\s*;\s*(.*)/.exec(part.trim());
    if (!match) continue;
    const params = match[2];
    const relMatch = /\brel\s*=\s*(?:"([^"]*)"|([^;\s,]+))/i.exec(params);
    const rel = relMatch ? (relMatch[1] ?? relMatch[2] ?? "") : "";
    if (rel.toLowerCase().split(/\s+/).includes("next")) {
      return match[1];
    }
  }
  return null;
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let firstError: unknown = null;
  let failed = false;

  const workerCount = Math.max(1, Math.min(limit, items.length));
  const workers: Array<Promise<void>> = [];
  for (let w = 0; w < workerCount; w++) {
    workers.push(
      (async () => {
        while (!failed) {
          const index = nextIndex;
          nextIndex += 1;
          if (index >= items.length) return;
          try {
            results[index] = await fn(items[index], index);
          } catch (error) {
            if (!failed) {
              failed = true;
              firstError = error;
            }
            return;
          }
        }
      })(),
    );
  }

  await Promise.all(workers);
  if (failed) throw firstError;
  return results;
}

export class CanvasClient {
  private readonly baseUrl: string;
  private readonly origin: string;
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;

  constructor(baseUrl: string, token: string, fetchImpl: typeof fetch = fetch) {
    this.baseUrl = normaliseBaseUrl(baseUrl);
    this.origin = new URL(this.baseUrl).origin;
    this.token = typeof token === "string" ? token.trim() : "";
    this.fetchImpl = fetchImpl;
  }

  private async request(url: string): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method: "GET",
        cache: "no-store",
        // A redirect could lead to plain http or an IP address, skipping the URL checks.
        redirect: "error",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${this.token}`,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new CanvasError("network", "Could not reach Canvas");
    }

    if (res.status === 401) {
      throw new CanvasError("unauthorized", "Canvas rejected the access token", 401);
    }
    if (res.status === 403) {
      throw new CanvasError("forbidden", "Canvas denied access to this resource", 403);
    }
    if (res.status === 404) {
      throw new CanvasError("not_found", "Canvas resource was not found", 404);
    }
    if (!res.ok) {
      throw new CanvasError(
        "http_error",
        `Canvas request failed with status ${res.status}`,
        res.status,
      );
    }
    return res;
  }

  private async parseJson(res: Response): Promise<unknown> {
    try {
      return (await res.json()) as unknown;
    } catch {
      throw new CanvasError("bad_response", "Canvas returned an invalid response", res.status);
    }
  }

  private resolveNextUrl(rawNext: string | null): string | null {
    if (!rawNext) return null;
    try {
      const next = new URL(rawNext, this.baseUrl);
      // Never send the bearer token to a different host or over plain http.
      if (next.protocol !== "https:" || next.origin !== this.origin) return null;
      if (!next.searchParams.has("per_page")) {
        next.searchParams.set("per_page", String(PER_PAGE));
      }
      return next.toString();
    } catch {
      return null;
    }
  }

  private async getAll<T>(path: string, params: QueryPair[] = []): Promise<T[]> {
    const initial = new URL(`${this.baseUrl}${path}`);
    let hasPerPage = false;
    for (const [key, value] of params) {
      if (key === "per_page") hasPerPage = true;
      initial.searchParams.append(key, value);
    }
    if (!hasPerPage) initial.searchParams.set("per_page", String(PER_PAGE));

    const results: T[] = [];
    let nextUrl: string | null = initial.toString();
    let pages = 0;

    while (nextUrl && pages < MAX_PAGES) {
      const res = await this.request(nextUrl);
      const data = await this.parseJson(res);
      if (!Array.isArray(data)) {
        throw new CanvasError("bad_response", "Canvas returned an unexpected response", res.status);
      }
      for (const item of data) results.push(item as T);
      pages += 1;
      nextUrl = this.resolveNextUrl(parseNextLink(res.headers.get("link")));
    }

    return results;
  }

  async getSelf(): Promise<CanvasSelf> {
    // /api/v1/users/self returns a single object, not a list, so bypass getAll.
    const res = await this.request(`${this.baseUrl}/api/v1/users/self`);
    const data = await this.parseJson(res);
    if (typeof data !== "object" || data === null) {
      throw new CanvasError("bad_response", "Canvas returned an unexpected response", res.status);
    }
    const record = data as Record<string, unknown>;
    const id = typeof record.id === "number" ? record.id : Number(record.id);
    return {
      id: Number.isFinite(id) ? id : 0,
      name: typeof record.name === "string" ? record.name : "",
    };
  }

  async getCourses(): Promise<CanvasCourseDTO[]> {
    const raw = await this.getAll<RawCourse>("/api/v1/courses", [
      ["enrollment_state", "active"],
      ["include[]", "term"],
      ["state[]", "available"],
    ]);

    const courses: CanvasCourseDTO[] = [];
    for (const course of raw) {
      if (!course || typeof course !== "object") continue;
      if (course.access_restricted_by_date === true) continue;
      const id = typeof course.id === "number" ? course.id : Number(course.id);
      if (!Number.isFinite(id)) continue;
      const name = typeof course.name === "string" ? course.name : "";
      const courseCode = typeof course.course_code === "string" ? course.course_code : "";
      courses.push({
        id,
        name,
        courseCode,
        moduleCode: extractCode(courseCode) ?? extractCode(name),
      });
    }
    return courses;
  }

  async getAssignments(courseId: number): Promise<CanvasAssignmentDTO[]> {
    const raw = await this.getAll<RawAssignment>(
      `/api/v1/courses/${encodeURIComponent(String(courseId))}/assignments`,
      [
        ["include[]", "submission"],
        ["order_by", "due_at"],
      ],
    );

    const assignments: CanvasAssignmentDTO[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      if (item.published === false) continue;
      const id = typeof item.id === "number" ? item.id : Number(item.id);
      if (!Number.isFinite(id)) continue;

      const submission = item.submission ?? null;
      const workflowState =
        submission && typeof submission.workflow_state === "string"
          ? submission.workflow_state
          : "";
      const submitted =
        SUBMITTED_STATES.has(workflowState) ||
        Boolean(submission && submission.submitted_at);

      const submissionTypes = Array.isArray(item.submission_types) ? item.submission_types : [];
      let kind: CanvasAssignmentDTO["kind"] = "assignment";
      if (submissionTypes.includes("online_quiz")) kind = "quiz";
      else if (submissionTypes.includes("discussion_topic")) kind = "discussion";

      const pointsPossible =
        typeof item.points_possible === "number" && Number.isFinite(item.points_possible)
          ? item.points_possible
          : null;

      assignments.push({
        id,
        courseId,
        name: typeof item.name === "string" ? item.name : "",
        description: htmlToText(item.description, AI_LIMITS.summaryMaxChars),
        dueAt: typeof item.due_at === "string" ? item.due_at : null,
        pointsPossible,
        htmlUrl: typeof item.html_url === "string" ? item.html_url : "",
        submitted,
        kind,
      });
    }
    return assignments;
  }

  async getEvents(
    courseIds: number[],
    startDate: string,
    endDate: string,
  ): Promise<CanvasEventDTO[]> {
    const ids = Array.from(
      new Set(courseIds.filter((id) => typeof id === "number" && Number.isFinite(id))),
    );
    if (ids.length === 0) return [];

    const events: CanvasEventDTO[] = [];
    for (let i = 0; i < ids.length; i += EVENT_CONTEXT_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + EVENT_CONTEXT_CHUNK_SIZE);
      const params: QueryPair[] = [["type", "event"]];
      for (const id of chunk) params.push(["context_codes[]", `course_${id}`]);
      if (startDate) params.push(["start_date", startDate]);
      if (endDate) params.push(["end_date", endDate]);

      try {
        const raw = await this.getAll<RawCalendarEvent>("/api/v1/calendar_events", params);
        for (const item of raw) {
          if (!item || typeof item !== "object") continue;
          events.push(mapEvent(item));
        }
      } catch (error) {
        if (
          error instanceof CanvasError &&
          (error.code === "forbidden" || error.code === "not_found")
        ) {
          continue;
        }
        throw error;
      }
    }
    return events;
  }

  async getAnnouncements(
    courseIds: number[],
    since: string,
  ): Promise<CanvasAnnouncementDTO[]> {
    const ids = Array.from(
      new Set(courseIds.filter((id) => typeof id === "number" && Number.isFinite(id))),
    );
    if (ids.length === 0) return [];

    const endDate = toIsoDate(addDays(new Date(), 1));
    const effectiveSince = since && since > endDate ? endDate : since;
    const byId = new Map<number, CanvasAnnouncementDTO>();

    for (let i = 0; i < ids.length; i += ANNOUNCEMENT_CONTEXT_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + ANNOUNCEMENT_CONTEXT_CHUNK_SIZE);
      const params: QueryPair[] = [];
      for (const id of chunk) params.push(["context_codes[]", `course_${id}`]);
      if (effectiveSince) params.push(["start_date", effectiveSince]);
      params.push(["end_date", endDate]);
      params.push(["active_only", "true"]);

      try {
        const raw = await this.getAll<RawAnnouncement>("/api/v1/announcements", params);
        for (const item of raw) {
          const announcement = mapAnnouncement(item);
          if (announcement && !byId.has(announcement.id)) {
            byId.set(announcement.id, announcement);
          }
        }
      } catch (error) {
        if (
          error instanceof CanvasError &&
          (error.code === "forbidden" || error.code === "not_found")
        ) {
          continue;
        }
        throw error;
      }
    }

    return Array.from(byId.values()).sort((a, b) => {
      const diff = Date.parse(a.postedAt) - Date.parse(b.postedAt);
      return Number.isNaN(diff) ? a.postedAt.localeCompare(b.postedAt) : diff;
    });
  }

  async sync(options: CanvasSyncOptions = {}): Promise<CanvasSyncResponse> {
    const courses = await this.getCourses();
    const courseIds = courses.map((course) => course.id);
    const now = new Date();

    const assignmentsPromise = mapWithConcurrency(
      courses,
      ASSIGNMENT_CONCURRENCY,
      async (course): Promise<CanvasAssignmentDTO[]> => {
        try {
          return await this.getAssignments(course.id);
        } catch (error) {
          if (
            error instanceof CanvasError &&
            (error.code === "forbidden" || error.code === "not_found")
          ) {
            return [];
          }
          throw error;
        }
      },
    ).then((lists) => lists.flat());

    const eventsPromise =
      options.includeEvents && courses.length > 0
        ? this.getEvents(
            courseIds,
            options.start ?? toIsoDate(now),
            options.end ?? toIsoDate(addDays(now, DEFAULT_EVENT_RANGE_DAYS)),
          )
        : Promise.resolve<CanvasEventDTO[]>([]);

    const announcementsPromise = options.includeAnnouncements
      ? this.getAnnouncements(
          courseIds,
          options.announcementsSince ??
            options.start ??
            toIsoDate(addDays(now, -DEFAULT_ANNOUNCEMENT_SINCE_DAYS)),
        )
      : Promise.resolve<CanvasAnnouncementDTO[] | undefined>(undefined);

    const [assignments, events, announcements] = await Promise.all([
      assignmentsPromise,
      eventsPromise,
      announcementsPromise,
    ]);

    const response: CanvasSyncResponse = {
      courses,
      assignments,
      events,
      fetchedAt: new Date().toISOString(),
    };
    if (announcements !== undefined) response.announcements = announcements;
    return response;
  }
}

function nonEmptyString(value: string | null | undefined): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function mapAnnouncement(raw: RawAnnouncement): CanvasAnnouncementDTO | null {
  if (!raw || typeof raw !== "object") return null;

  let id: number;
  if (typeof raw.id === "number") {
    id = raw.id;
  } else if (typeof raw.id === "string" && raw.id.trim().length > 0) {
    id = Number(raw.id.trim());
  } else {
    return null;
  }
  if (!Number.isFinite(id)) return null;

  const context = typeof raw.context_code === "string" ? /^course_(\d+)$/.exec(raw.context_code) : null;
  if (!context) return null;
  const courseId = Number(context[1]);
  if (!Number.isFinite(courseId)) return null;

  const postedAt =
    nonEmptyString(raw.posted_at) ??
    nonEmptyString(raw.delayed_post_at) ??
    nonEmptyString(raw.created_at);
  if (!postedAt) return null;

  return {
    id,
    courseId,
    title: typeof raw.title === "string" ? raw.title : "",
    message: htmlToText(raw.message, ANNOUNCEMENT_MESSAGE_MAX_CHARS),
    postedAt,
    htmlUrl: typeof raw.html_url === "string" ? raw.html_url : "",
  };
}

function mapEvent(raw: RawCalendarEvent): CanvasEventDTO {
  const context = typeof raw.context_code === "string" ? /^course_(\d+)$/.exec(raw.context_code) : null;
  const courseId = context ? Number(context[1]) : null;
  return {
    id: raw.id === undefined || raw.id === null ? "" : String(raw.id),
    courseId: courseId !== null && Number.isFinite(courseId) ? courseId : null,
    title: typeof raw.title === "string" ? raw.title : "",
    startAt: typeof raw.start_at === "string" ? raw.start_at : "",
    endAt: typeof raw.end_at === "string" ? raw.end_at : null,
    allDay: Boolean(raw.all_day),
    htmlUrl: typeof raw.html_url === "string" ? raw.html_url : "",
  };
}
