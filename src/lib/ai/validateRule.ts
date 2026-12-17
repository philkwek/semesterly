// Output validator for AI automation rules: coerce model JSON into the shared
// RuleAiResult shape, rejecting only unusable input. Pure; imports only types
// and constants.

import type { RuleAiResult, RuleSchedule } from "@/lib/ai/contract";
import {
  TASK_KINDS,
  type LessonType,
  type Priority,
  type TaskKind,
  type Weekday,
} from "@/lib/types";

const MAX_TITLE_CHARS = 120;
const MAX_NOTES_CHARS = 500;
const MIN_WEEK = 1;
const MAX_WEEK = 30;
const MIN_OFFSET_DAYS = -6;
const MAX_OFFSET_DAYS = 6;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const LESSON_TYPES: readonly LessonType[] = [
  "Lecture",
  "Tutorial",
  "Laboratory",
  "Recitation",
  "Sectional Teaching",
  "Seminar-Style Module Class",
  "Workshop",
  "Other",
];

const LESSON_TYPE_ALIASES: Record<string, LessonType> = {
  lec: "Lecture",
  lecture: "Lecture",
  tut: "Tutorial",
  tutorial: "Tutorial",
  lab: "Laboratory",
  laboratory: "Laboratory",
  rec: "Recitation",
  recitation: "Recitation",
  sectional: "Sectional Teaching",
  "sectional teaching": "Sectional Teaching",
  seminar: "Seminar-Style Module Class",
  "seminar-style module class": "Seminar-Style Module Class",
  "seminar style module class": "Seminar-Style Module Class",
  workshop: "Workshop",
  other: "Other",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toInteger(value: unknown): number | null {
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

function toWeekday(value: unknown): Weekday | null {
  const n = toInteger(value);
  return n !== null && n >= 1 && n <= 7 ? (n as Weekday) : null;
}

function cleanTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_TITLE_CHARS).trim();
}

function matchModuleCode(value: unknown, moduleCodes: string[]): string | null {
  if (typeof value !== "string") return null;
  const needle = value.trim().toUpperCase();
  if (!needle) return null;
  for (const code of moduleCodes) {
    if (code.trim().toUpperCase() === needle) return code;
  }
  return null;
}

function normaliseKind(value: unknown): TaskKind {
  if (typeof value === "string") {
    const lowered = value.trim().toLowerCase();
    if ((TASK_KINDS as string[]).includes(lowered)) return lowered as TaskKind;
  }
  return "todo";
}

function normalisePriority(value: unknown): Priority {
  const n = toInteger(value);
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : 3;
}

function cleanNotes(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, MAX_NOTES_CHARS).trim();
}

function validTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return TIME_RE.test(trimmed) ? trimmed : null;
}

function parseWeeks(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const weeks = new Set<number>();
  for (const entry of value) {
    const n = toInteger(entry);
    if (n !== null && n >= MIN_WEEK && n <= MAX_WEEK) weeks.add(n);
  }
  if (weeks.size === 0) return null;
  return Array.from(weeks).sort((a, b) => a - b);
}

/** Matches LessonType values case-insensitively, plus common student aliases. */
function normaliseLessonType(value: unknown): LessonType | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (!key) return null;
  const alias = LESSON_TYPE_ALIASES[key];
  if (alias) return alias;
  for (const lessonType of LESSON_TYPES) {
    if (lessonType.toLowerCase() === key) return lessonType;
  }
  return null;
}

function parseDays(value: unknown): Weekday[] | null {
  if (!Array.isArray(value)) return null;
  const days = new Set<Weekday>();
  for (const entry of value) {
    const day = toWeekday(entry);
    if (day !== null) days.add(day);
  }
  if (days.size === 0) return null;
  return Array.from(days).sort((a, b) => a - b);
}

function parseSchedule(value: unknown): RuleSchedule | string {
  if (!isRecord(value)) {
    return 'Rule schedule must be {"type":"days","days":[...]} or {"type":"relativeToClass","lessonType":...,"offsetDays":...}';
  }
  if (value.type === "days") {
    const days = parseDays(value.days);
    if (!days) return "Rule schedule days must be a non-empty list of weekdays 1-7";
    return { type: "days", days };
  }
  if (value.type === "relativeToClass") {
    const lessonType = normaliseLessonType(value.lessonType);
    if (!lessonType) return "Rule schedule lessonType is not a recognised class type";
    const offsetDays = toInteger(value.offsetDays);
    if (offsetDays === null || offsetDays < MIN_OFFSET_DAYS || offsetDays > MAX_OFFSET_DAYS) {
      return `Rule schedule offsetDays must be an integer between ${MIN_OFFSET_DAYS} and ${MAX_OFFSET_DAYS}`;
    }
    return { type: "relativeToClass", lessonType, offsetDays };
  }
  return 'Rule schedule type must be "days" or "relativeToClass"';
}

/**
 * Validates an automation-rule model reply. Returns an error string when the
 * reply is not an object, has no usable title or no valid schedule; everything
 * else is coerced leniently.
 */
export function validateRuleAiResult(
  raw: unknown,
  moduleCodes: string[],
): RuleAiResult | string {
  if (!isRecord(raw)) return "Rule result must be a JSON object";
  const titleTemplate = cleanTitle(raw.titleTemplate);
  if (!titleTemplate) return "Rule result is missing a titleTemplate";
  const schedule = parseSchedule(raw.schedule);
  if (typeof schedule === "string") return schedule;

  return {
    moduleCode: matchModuleCode(raw.moduleCode, moduleCodes),
    titleTemplate,
    kind: normaliseKind(raw.kind),
    priority: normalisePriority(raw.priority),
    notes: cleanNotes(raw.notes),
    weeks: parseWeeks(raw.weeks),
    dueTime: validTime(raw.dueTime),
    schedule,
  };
}
