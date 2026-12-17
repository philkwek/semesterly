// Request body parser for POST /api/ai/rule. Pure: validates and coerces
// untrusted JSON into the contract request type, returning either a typed
// value or an AI error code/message.

import type { RuleAiRequest, RuleClassSlotContext } from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import { LESSON_TYPES, type HHmm, type LessonType, type Weekday } from "@/lib/types";
import {
  cleanSingleLine,
  invalidInput,
  isRecord,
  MAX_MODULE_FIELD_CHARS,
  parseModules,
  parseSemesterContext,
  tooLarge,
  type ParseResult,
} from "./aiRequests";

const MAX_CLASS_SLOTS = 100;
const MAX_WEEK = 30;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function validHHmm(value: unknown): HHmm | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return TIME_RE.test(trimmed) ? trimmed : null;
}

function validLessonType(value: unknown): LessonType | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return (LESSON_TYPES as readonly string[]).includes(trimmed) ? (trimmed as LessonType) : null;
}

function parseClassSlots(raw: unknown): RuleClassSlotContext[] {
  if (!Array.isArray(raw)) return [];
  const slots: RuleClassSlotContext[] = [];
  for (const entry of raw) {
    if (slots.length >= MAX_CLASS_SLOTS) break;
    if (!isRecord(entry)) continue;
    const moduleCode = cleanSingleLine(entry.moduleCode, MAX_MODULE_FIELD_CHARS);
    if (!moduleCode) continue;
    const lessonType = validLessonType(entry.lessonType);
    if (!lessonType) continue;
    if (
      typeof entry.day !== "number" ||
      !Number.isInteger(entry.day) ||
      entry.day < 1 ||
      entry.day > 7
    ) {
      continue;
    }
    const start = validHHmm(entry.start);
    if (!start) continue;
    const end = validHHmm(entry.end);
    if (!end) continue;
    if (!Array.isArray(entry.weeks) || entry.weeks.length > MAX_WEEK) continue;
    if (
      !entry.weeks.every(
        (week) => typeof week === "number" && Number.isInteger(week) && week >= 1 && week <= MAX_WEEK,
      )
    ) {
      continue;
    }
    slots.push({
      moduleCode,
      lessonType,
      day: entry.day as Weekday,
      start,
      end,
      weeks: [...(entry.weeks as number[])],
    });
  }
  return slots;
}

/** Parses POST /api/ai/rule input. */
export function parseRuleRequest(raw: unknown): ParseResult<RuleAiRequest> {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");

  if (typeof raw.text !== "string") return invalidInput("text must be a string");
  const text = raw.text.trim();
  if (!text) return invalidInput("text must not be blank");
  if (text.length > AI_LIMITS.ruleMaxChars) {
    return tooLarge(`text must be at most ${AI_LIMITS.ruleMaxChars} characters`);
  }

  const semester = parseSemesterContext(raw.semester);
  if (!semester) return invalidInput("semester is required and must be valid");

  return {
    value: {
      text,
      modules: parseModules(raw.modules),
      classSlots: parseClassSlots(raw.classSlots),
      semester,
    },
  };
}
