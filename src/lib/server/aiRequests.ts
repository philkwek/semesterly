// Request body parsers for the /api/ai/* routes. Pure functions: validate and
// coerce untrusted JSON into the contract request types, returning either a
// typed value or an AI error code/message.

import type {
  AiErrorCode,
  AiSemesterContext,
  OutlineRequest,
  QuickAddAiRequest,
  TranscribeRequest,
} from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { ISODate, School } from "@/lib/types";

export type ParseResult<T> =
  | { value: T }
  | { error: AiErrorCode; message: string };

export const MAX_MODULES = 60;
export const MAX_MODULE_FIELD_CHARS = 100;
const MAX_SEMESTER_NAME_CHARS = 120;
const MAX_TEACHING_WEEKS = 30;
const MAX_EXAM_WEEKS = 12;
const MAX_PAGE_NUMBER = 2000;
const SCHOOLS: readonly School[] = ["NUS", "NTU", "SMU", "Other"];
const IMAGE_PREFIXES = ["data:image/jpeg;base64,", "data:image/png;base64,"] as const;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2}))?$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export function invalidInput<T>(message: string): ParseResult<T> {
  return { error: "invalid_input", message };
}

export function tooLarge<T>(message: string): ParseResult<T> {
  return { error: "too_large", message };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Strips CR/LF for single-line system-prompt fields and caps length. */
export function cleanSingleLine(value: unknown, maxChars: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\r\n]+/g, " ").trim().slice(0, maxChars).trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Validates an ISO-8601 date-time string with explicit Z or ±HH:MM offset. */
export function isIsoDateTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!ISO_DATETIME_RE.test(trimmed) || Number.isNaN(Date.parse(trimmed))) return null;
  return trimmed;
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** Returns the trimmed "YYYY-MM-DD" string when it names a real calendar date. */
function validISODate(value: unknown): ISODate | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return trimmed;
}

function nonBlankString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isSchool(value: unknown): value is School {
  return typeof value === "string" && (SCHOOLS as readonly string[]).includes(value);
}

/**
 * Validates the semester facts subset sent with AI requests. Returns null when
 * any field is missing, wrongly typed or out of range.
 */
export function parseSemesterContext(raw: unknown): AiSemesterContext | null {
  if (!isRecord(raw)) return null;

  const name = cleanSingleLine(raw.name, MAX_SEMESTER_NAME_CHARS);
  if (!name) return null;

  const startDate = validISODate(raw.startDate);
  if (!startDate) return null;

  if (!isIntegerInRange(raw.teachingWeeks, 1, MAX_TEACHING_WEEKS)) return null;
  const teachingWeeks = raw.teachingWeeks;

  if (!isIntegerInRange(raw.recessAfterWeek, 0, teachingWeeks)) return null;
  const recessAfterWeek = raw.recessAfterWeek;

  if (typeof raw.hasReadingWeek !== "boolean") return null;

  if (!isIntegerInRange(raw.examWeeks, 0, MAX_EXAM_WEEKS)) return null;
  const examWeeks = raw.examWeeks;

  if (!isSchool(raw.school)) return null;

  return {
    name,
    school: raw.school,
    startDate,
    teachingWeeks,
    recessAfterWeek,
    hasReadingWeek: raw.hasReadingWeek,
    examWeeks,
  };
}

export function parseModules(raw: unknown): { code: string; name: string }[] {
  if (!Array.isArray(raw)) return [];
  const modules: { code: string; name: string }[] = [];
  for (const entry of raw) {
    if (modules.length >= MAX_MODULES) break;
    if (!isRecord(entry)) continue;
    if (typeof entry.code !== "string" || typeof entry.name !== "string") continue;
    const code = cleanSingleLine(entry.code, MAX_MODULE_FIELD_CHARS);
    if (!code) continue;
    const name = cleanSingleLine(entry.name, MAX_MODULE_FIELD_CHARS) ?? "";
    modules.push({ code, name });
  }
  return modules;
}

/** Parses POST /api/ai/quickadd input. */
export function parseQuickAddRequest(raw: unknown): ParseResult<QuickAddAiRequest> {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");

  if (typeof raw.text !== "string") return invalidInput("text must be a string");
  const text = raw.text.trim();
  if (!text) return invalidInput("text must not be blank");
  if (text.length > AI_LIMITS.quickAddMaxChars) {
    return tooLarge(`text must be at most ${AI_LIMITS.quickAddMaxChars} characters`);
  }

  const now = isIsoDateTime(raw.now);
  if (!now) {
    return invalidInput("now must be an ISO date-time string");
  }

  return {
    value: {
      text,
      modules: parseModules(raw.modules),
      semester: parseSemesterContext(raw.semester),
      now,
    },
  };
}

function decodedBase64Bytes(base64: string): number {
  const unpadded = base64.replace(/=+$/, "");
  return Math.floor((unpadded.length * 3) / 4);
}

/** Parses POST /api/ai/transcribe input (one JPEG/PNG page data URL). */
export function parseTranscribeRequest(raw: unknown): ParseResult<TranscribeRequest> {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");

  if (typeof raw.image !== "string") return invalidInput("image must be a data URL string");
  const image = raw.image;
  const prefix = IMAGE_PREFIXES.find((candidate) => image.startsWith(candidate));
  if (!prefix) {
    return invalidInput("image must be a JPEG or PNG base64 data URL");
  }
  const payload = image.slice(prefix.length);
  if (payload.length === 0 || !BASE64_RE.test(payload)) {
    return invalidInput("image must contain valid non-empty base64 data");
  }
  if (decodedBase64Bytes(payload) > AI_LIMITS.maxImageBytes) {
    return tooLarge(`image must be at most ${AI_LIMITS.maxImageBytes} bytes`);
  }

  if (!isIntegerInRange(raw.pageNumber, 1, MAX_PAGE_NUMBER)) {
    return invalidInput(`pageNumber must be an integer between 1 and ${MAX_PAGE_NUMBER}`);
  }

  const value: TranscribeRequest = { image, pageNumber: raw.pageNumber };
  if (raw.source !== undefined) {
    if (raw.source !== "outline" && raw.source !== "handwriting") {
      return invalidInput('source must be "outline" or "handwriting"');
    }
    value.source = raw.source;
  }

  return { value };
}

/** Parses POST /api/ai/outline input. */
export function parseOutlineRequest(raw: unknown): ParseResult<OutlineRequest> {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");

  const moduleCode = nonBlankString(raw.moduleCode);
  if (!moduleCode) return invalidInput("moduleCode must be a non-blank string");
  if (moduleCode.length > MAX_MODULE_FIELD_CHARS) {
    return invalidInput(`moduleCode must be at most ${MAX_MODULE_FIELD_CHARS} characters`);
  }

  const moduleName = cleanSingleLine(raw.moduleName, MAX_MODULE_FIELD_CHARS);
  if (!moduleName) return invalidInput("moduleName must be a non-blank string");

  const semester = parseSemesterContext(raw.semester);
  if (!semester) return invalidInput("semester is required and must be valid");

  const today = validISODate(raw.today);
  if (!today) return invalidInput("today must be a YYYY-MM-DD date");

  if (typeof raw.text !== "string") return invalidInput("text must be a string");
  const text = raw.text.trim();
  if (!text) return invalidInput("text must not be blank");
  if (text.length > AI_LIMITS.outlineMaxChars) {
    return tooLarge(`text must be at most ${AI_LIMITS.outlineMaxChars} characters`);
  }

  return {
    value: { moduleCode, moduleName, semester, today, text },
  };
}
