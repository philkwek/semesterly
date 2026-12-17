// Client-side helpers for AI quick add: decides when to offer the AI fallback,
// shapes the module list for the request, and maps an AI result into a local
// QuickAddResult using the academic calendar. Pure.

import type { AiSemesterContext, QuickAddAiResult } from "@/lib/ai/contract";
import { resolveDateRef } from "@/lib/ai/dateRef";
import type { QuickAddResult } from "@/lib/quickadd";
import type { ID, Module } from "@/lib/types";

const WEEKDAY_NAMES =
  "monday|tuesday|tues|wednesday|weds|thursday|thurs|thur|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun";
const MONTH_NAMES =
  "january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec";

const DATE_CUE_RE = new RegExp(
  [
    "\\b(?:weeks?|wks?)\\b",
    "\\b(?:recess|reading|exams?)\\b",
    "\\b(?:after|before|next|this|tmr|tomorrow|tonight|eod|eow)\\b",
    "\\bend\\s+of\\b",
    "\\b(?:by|due)\\b",
    `\\b(?:${WEEKDAY_NAMES})\\b\\.?`,
    `\\b(?:${MONTH_NAMES})\\b\\.?`,
    "\\b\\d+(?:st|nd|rd|th)\\b",
    "\\b\\d{1,2}/\\d{1,2}\\b",
  ].join("|"),
  "i",
);

const MIN_AI_TEXT_CHARS = 6;

/**
 * True when the AI fallback may understand the line better than the local
 * parser: it names academic-calendar periods, or no date was found but the
 * line still looks date-ish.
 */
export function shouldOfferAi(text: string, parsed: QuickAddResult): boolean {
  if (text.trim().length < MIN_AI_TEXT_CHARS) return false;
  // Academic-calendar phrases the deterministic parser can misread (e.g. it
  // takes "the thursday after recess week" as this Thursday): offer AI even
  // when it found a date.
  if (ACADEMIC_CUE_RE.test(text)) return true;
  if (parsed.due !== null) return false;
  return DATE_CUE_RE.test(text);
}

const ACADEMIC_CUE_RE =
  /\b(recess|reading\s+week|exam\s+week|week\s*\d{1,2}|wk\s*\d{1,2}|after|before)\b/i;

/** Modules to send with a quick-add AI request (non-archived only). */
export function toAiRequestModules(modules: Module[]): { code: string; name: string }[] {
  return modules
    .filter((mod) => !mod.archived)
    .map((mod) => ({ code: mod.code, name: mod.name }));
}

function findModuleIdByCode(code: string | null, modules: Module[]): ID | null {
  if (!code) return null;
  const needle = code.trim().toLowerCase();
  if (!needle) return null;
  for (const mod of modules) {
    if (mod.archived) continue;
    if (mod.code.trim().toLowerCase() === needle) return mod.id;
  }
  return null;
}

/** Maps an AI quick-add result to the same shape as parseQuickAdd. */
export function aiResultToQuickAdd(
  result: QuickAddAiResult,
  ctx: { modules: Module[]; semester: AiSemesterContext | null; now: Date },
): QuickAddResult {
  const moduleId = findModuleIdByCode(result.moduleCode, ctx.modules);
  const { due, allDay } = resolveDateRef(ctx.semester, result.date, ctx.now);
  return {
    title: result.title,
    moduleId,
    kind: result.kind,
    due,
    allDay,
    priority: result.priority,
  };
}
