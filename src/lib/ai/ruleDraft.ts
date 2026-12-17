// Turns an AI automation-rule result into editable rule values using the
// user's real timetable: maps module codes, resolves class-relative schedules
// to weekdays and weeks, and flags recess-week edge cases. Pure.

import type { RuleAiResult } from "@/lib/ai/contract";
import type {
  ClassSlot,
  HHmm,
  ID,
  Module,
  Priority,
  Semester,
  TaskKind,
  Weekday,
} from "@/lib/types";

export interface RuleDraft {
  moduleId: ID | null;
  titleTemplate: string;
  kind: TaskKind;
  priority: Priority;
  notes: string;
  weeks: number[];
  days: Weekday[];
  dueTime: HHmm;
  classSlotId: ID | null;
}

export type BuildRuleDraftResult =
  | { draft: RuleDraft; warnings: string[] }
  | { error: string };

const ALLOWED_TOKENS = new Set(["module", "code", "week", "date", "day", "n"]);
const DEFAULT_DUE_TIME = "23:59";
const DIFFERENT_SHIFT_WARNING =
  "Your classes shift to different weeks, so the rule weeks were not shifted — check it in the preview.";

function cleanTitleTemplate(template: string): string {
  return template
    .replace(/\{([^{}]*)\}/g, (full, token: string) => (ALLOWED_TOKENS.has(token) ? full : ""))
    .replace(/\s+/g, " ")
    .trim();
}

function findModule(code: string | null, modules: Module[]): Module | null {
  if (!code) return null;
  const needle = code.trim().toLowerCase();
  if (!needle) return null;
  for (const mod of modules) {
    if (mod.archived) continue;
    if (mod.code.trim().toLowerCase() === needle) return mod;
  }
  return null;
}

function uniqueSortedWeeks(weeks: number[], teachingWeeks: number): number[] {
  return Array.from(
    new Set(weeks.filter((w) => Number.isInteger(w) && w >= 1 && w <= teachingWeeks)),
  ).sort((a, b) => a - b);
}

function uniqueSortedDays(days: number[]): Weekday[] {
  return Array.from(
    new Set(days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)),
  ).sort((a, b) => a - b) as Weekday[];
}

function defaultWeeks(teachingWeeks: number): number[] {
  const count = Math.max(0, Math.floor(teachingWeeks));
  return Array.from({ length: count }, (_, i) => i + 1);
}

function earliestStart(slots: ClassSlot[]): HHmm {
  return slots.reduce<HHmm>(
    (earliest, slot) => (slot.start < earliest ? slot.start : earliest),
    slots[0].start,
  );
}

/**
 * Builds editor values for an automation rule from an AI result plus the
 * user's modules, timetable slots and semester. Returns an error string when
 * the rule cannot be anchored to real classes or has no usable weeks/title.
 */
export function buildRuleDraft(
  result: RuleAiResult,
  ctx: { modules: Module[]; slots: ClassSlot[]; semester: Semester },
): BuildRuleDraftResult {
  const mod = findModule(result.moduleCode, ctx.modules);
  const titleTemplate = cleanTitleTemplate(result.titleTemplate);
  if (!titleTemplate) return { error: "The title template is empty." };

  const teachingWeeks = Math.max(0, Math.floor(ctx.semester.teachingWeeks));
  const warnings: string[] = [];

  if (result.schedule.type === "days") {
    const weeks =
      result.weeks === null
        ? defaultWeeks(teachingWeeks)
        : uniqueSortedWeeks(result.weeks, teachingWeeks);
    if (weeks.length === 0) return { error: "No teaching weeks left for this automation." };
    return {
      draft: {
        moduleId: mod?.id ?? null,
        titleTemplate,
        kind: result.kind,
        priority: result.priority,
        notes: result.notes,
        weeks,
        days: uniqueSortedDays(result.schedule.days),
        dueTime: result.dueTime ?? DEFAULT_DUE_TIME,
        classSlotId: null,
      },
      warnings,
    };
  }

  const { lessonType, offsetDays } = result.schedule;
  if (!mod) return { error: "Say which module the classes belong to." };

  const matching = ctx.slots.filter(
    (slot) =>
      slot.moduleId === mod.id &&
      slot.semesterId === ctx.semester.id &&
      slot.lessonType === lessonType,
  );
  if (matching.length === 0) {
    return { error: `No ${lessonType} classes for ${mod.code} in your timetable.` };
  }

  const targets: number[] = [];
  const shifts: number[] = [];
  for (const slot of matching) {
    let target = slot.day + offsetDays;
    let shift = 0;
    if (target < 1) {
      target += 7;
      shift = -1;
    } else if (target > 7) {
      target -= 7;
      shift = 1;
    }
    targets.push(target);
    shifts.push(shift);
  }

  const baseWeeks =
    result.weeks === null
      ? Array.from(new Set(matching.flatMap((slot) => slot.weeks)))
      : result.weeks;

  const uniqueShifts = new Set(shifts);
  let shiftedWeeks = baseWeeks;
  if (uniqueShifts.size === 1) {
    const shift = shifts[0];
    if (shift !== 0) shiftedWeeks = baseWeeks.map((week) => week + shift);
    const hasRecess =
      ctx.semester.recessAfterWeek > 0 && ctx.semester.recessAfterWeek < teachingWeeks;
    if (shift === -1 && hasRecess && baseWeeks.includes(ctx.semester.recessAfterWeek + 1)) {
      warnings.push(
        `The task before week ${ctx.semester.recessAfterWeek + 1}'s class lands in week ${ctx.semester.recessAfterWeek}, not recess week — check it in the preview.`,
      );
    } else if (shift === 1 && hasRecess && baseWeeks.includes(ctx.semester.recessAfterWeek)) {
      warnings.push(
        `The task after week ${ctx.semester.recessAfterWeek}'s class lands in week ${ctx.semester.recessAfterWeek + 1}, not recess week — check it in the preview.`,
      );
    }
  } else {
    warnings.push(DIFFERENT_SHIFT_WARNING);
  }

  const weeks = uniqueSortedWeeks(shiftedWeeks, teachingWeeks);
  if (weeks.length === 0) return { error: "No teaching weeks left for this automation." };

  const dueTime =
    result.dueTime ?? (offsetDays === 0 ? earliestStart(matching) : DEFAULT_DUE_TIME);

  return {
    draft: {
      moduleId: mod.id,
      titleTemplate,
      kind: result.kind,
      priority: result.priority,
      notes: result.notes,
      weeks,
      days: uniqueSortedDays(targets),
      dueTime,
      classSlotId: matching.length === 1 ? matching[0].id : null,
    },
    warnings,
  };
}
