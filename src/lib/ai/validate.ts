// Output validators for AI assist: coerce model JSON into the shared contract
// types, rejecting only hopeless input. Pure; imports only types and constants.

import type {
  DateRef,
  OutlineItem,
  OutlineResponse,
  QuickAddAiResult,
} from "@/lib/ai/contract";
import { TASK_KINDS, type Priority, type TaskKind, type Weekday } from "@/lib/types";

const MAX_TITLE_CHARS = 200;
const MAX_QUOTE_CHARS = 200;
const MAX_OUTLINE_ITEMS = 60;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const FENCED_RE = /^```(?:markdown|md)?[ \t]*\r?\n([\s\S]*?)\r?\n?[ \t]*```$/;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function toInteger(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && Number.isInteger(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^-?\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isSafeInteger(n) ? n : null;
    }
  }
  return null;
}

export function toWeekday(value: unknown): Weekday | null {
  const n = toInteger(value);
  return n !== null && n >= 1 && n <= 7 ? (n as Weekday) : null;
}

function validISODate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const match = DATE_RE.exec(trimmed);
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

export function validTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return TIME_RE.test(trimmed) ? trimmed : null;
}

function withTime<T extends object>(base: T, rawTime: unknown): T & { time?: string } {
  const time = validTime(rawTime);
  return time ? { ...base, time } : base;
}

/**
 * Coerces a DateRef-shaped value from the model. Never fails: anything
 * unrecognisable becomes { type: "unknown" }. A malformed time is dropped.
 */
export function validateDateRef(raw: unknown): DateRef {
  if (!isRecord(raw)) return { type: "unknown" };

  switch (raw.type) {
    case "absolute": {
      const date = validISODate(raw.date);
      if (!date) return { type: "unknown" };
      return withTime({ type: "absolute" as const, date }, raw.time);
    }
    case "teachingWeek": {
      const week = toInteger(raw.week);
      const day = toWeekday(raw.day);
      if (week === null || week < 1 || day === null) return { type: "unknown" };
      return withTime({ type: "teachingWeek" as const, week, day }, raw.time);
    }
    case "special": {
      if (raw.period !== "recess" && raw.period !== "reading" && raw.period !== "exam") {
        return { type: "unknown" };
      }
      const base: {
        type: "special";
        period: "recess" | "reading" | "exam";
        weekOffset?: number;
        day?: Weekday;
      } = { type: "special", period: raw.period };
      if (raw.weekOffset !== undefined && raw.weekOffset !== null) {
        const offset = toInteger(raw.weekOffset);
        if (offset === null || offset < 0) return { type: "unknown" };
        base.weekOffset = offset;
      }
      if (raw.day !== undefined && raw.day !== null) {
        const day = toWeekday(raw.day);
        if (day === null) return { type: "unknown" };
        base.day = day;
      }
      return withTime(base, raw.time);
    }
    case "weekday": {
      const day = toInteger(raw.day);
      if (day === null || day < 1 || day > 7) return { type: "unknown" };
      const base: DateRef = raw.next === true
        ? { type: "weekday", day: day as Weekday, next: true }
        : { type: "weekday", day: day as Weekday };
      return withTime(base, raw.time);
    }
    case "relative": {
      const days = toInteger(raw.days);
      if (days === null) return { type: "unknown" };
      return withTime({ type: "relative" as const, days }, raw.time);
    }
    default:
      return { type: "unknown" };
  }
}

export function cleanText(value: unknown, maxChars: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxChars).trim();
}

export function cleanTitle(value: unknown, maxChars: number = MAX_TITLE_CHARS): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxChars).trim();
}

export function matchModuleCode(value: unknown, moduleCodes: string[]): string | null {
  if (typeof value !== "string") return null;
  const needle = value.trim().toUpperCase();
  if (!needle) return null;
  for (const code of moduleCodes) {
    if (code.trim().toUpperCase() === needle) return code;
  }
  return null;
}

export function normaliseKind(value: unknown): TaskKind {
  if (typeof value === "string") {
    const lowered = value.trim().toLowerCase();
    if ((TASK_KINDS as string[]).includes(lowered)) return lowered as TaskKind;
  }
  return "todo";
}

export function normalisePriority(value: unknown): Priority {
  const n = toInteger(value);
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : 3;
}

function parseWeightPercent(value: unknown): number | null {
  let n: number;
  if (typeof value === "number") {
    n = value;
  } else if (typeof value === "string") {
    const cleaned = value.trim().replace(/%$/, "").trim();
    if (!cleaned) return null;
    n = Number(cleaned);
  } else {
    return null;
  }
  if (!Number.isFinite(n) || n <= 0 || n > 100) return null;
  return n;
}

export function cleanQuote(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, MAX_QUOTE_CHARS).trim();
}

/** Returns `url` if it is an http(s) URL, or "" otherwise. */
export function safeHttpUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

/**
 * Validates a quick-add model reply. Returns an error string only when the
 * reply is not an object or has no usable title; everything else is coerced.
 */
export function validateQuickAddAiResult(
  raw: unknown,
  moduleCodes: string[],
): QuickAddAiResult | string {
  if (!isRecord(raw)) return "Quick-add result must be a JSON object";
  const title = cleanTitle(raw.title);
  if (!title) return "Quick-add result is missing a title";
  return {
    title,
    moduleCode: matchModuleCode(raw.moduleCode, moduleCodes),
    kind: normaliseKind(raw.kind),
    priority: normalisePriority(raw.priority),
    date: validateDateRef(raw.date),
  };
}

/**
 * Validates an outline extraction reply: accepts { items: [...] } or a bare
 * array. Drops items without a title, coerces fields and caps at 60 items.
 */
export function validateOutlineResponse(raw: unknown): OutlineResponse | string {
  let rawItems: unknown[];
  if (Array.isArray(raw)) {
    rawItems = raw;
  } else if (isRecord(raw) && Array.isArray(raw.items)) {
    rawItems = raw.items;
  } else {
    return 'Outline response must be {"items":[...]} or an array';
  }

  const items: OutlineItem[] = [];
  for (const candidate of rawItems) {
    if (items.length >= MAX_OUTLINE_ITEMS) break;
    if (!isRecord(candidate)) continue;
    const title = cleanTitle(candidate.title);
    if (!title) continue;
    items.push({
      title,
      kind: normaliseKind(candidate.kind),
      weightPercent: parseWeightPercent(candidate.weightPercent),
      date: validateDateRef(candidate.date),
      sourceQuote: cleanQuote(candidate.sourceQuote),
    });
  }
  return { items };
}

/**
 * Cleans a page transcription: trims, and strips a wrapping ```markdown or
 * ``` fence when the whole reply is fenced.
 */
export function validateTranscription(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  const match = FENCED_RE.exec(trimmed);
  if (match) return match[1].trim();
  return trimmed;
}
