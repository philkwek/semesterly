// Formatting + pure helpers shared by the automations and modules UI.

import type {
  AutomationRule,
  ID,
  Module,
  Semester,
  Task,
  Weekday,
} from "@/lib/types";
import { dateForTeachingWeekday } from "@/lib/academic";
import { occurrenceKey, renderTitle } from "@/lib/recurrence";

export const WEEKDAY_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

export const WEEKDAY_LETTER: Record<Weekday, string> = {
  1: "M",
  2: "T",
  3: "W",
  4: "T",
  5: "F",
  6: "S",
  7: "S",
};

export const WEEKDAY_LONG: Record<Weekday, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

export function normalizeSortedWeeks(weeks: number[]): number[] {
  return Array.from(new Set(weeks.filter((w) => Number.isInteger(w) && w >= 1))).sort(
    (a, b) => a - b,
  );
}

export function normalizeSortedDays(days: Weekday[]): Weekday[] {
  return Array.from(new Set(days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))).sort(
    (a, b) => a - b,
  ) as Weekday[];
}

export function allTeachingWeeks(teachingWeeks: number): number[] {
  const count = Math.max(1, Math.floor(teachingWeeks));
  return Array.from({ length: count }, (_, index) => index + 1);
}

/**
 * Human summary of teaching weeks, e.g. "Weeks 1–13", "Weeks 1, 3–5, 9",
 * "Week 5" or "No weeks".
 */
export function formatWeeks(weeks: number[]): string {
  const sorted = normalizeSortedWeeks(weeks);
  if (sorted.length === 0) return "No weeks";

  const parts: string[] = [];
  let runStart = sorted[0];
  let runEnd = sorted[0];

  const flush = () => {
    if (runEnd - runStart >= 2) {
      parts.push(`${runStart}–${runEnd}`);
    } else if (runEnd - runStart === 1) {
      parts.push(String(runStart), String(runEnd));
    } else {
      parts.push(String(runStart));
    }
  };

  for (let i = 1; i < sorted.length; i += 1) {
    const week = sorted[i];
    if (week === runEnd + 1) {
      runEnd = week;
    } else {
      flush();
      runStart = week;
      runEnd = week;
    }
  }
  flush();

  return `${sorted.length === 1 ? "Week" : "Weeks"} ${parts.join(", ")}`;
}

/** "Mon", "Mon & Thu" or "Mon, Wed & Fri". */
export function formatDays(days: Weekday[]): string {
  const sorted = normalizeSortedDays(days);
  if (sorted.length === 0) return "No days";
  const names = sorted.map((day) => WEEKDAY_SHORT[day]);
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

/** e.g. "Every Mon & Thu · 23:59 · Weeks 1–13". */
export function scheduleSummary(
  rule: Pick<AutomationRule, "days" | "dueTime" | "weeks">,
): string {
  const dayPart = rule.days.length === 0 ? "No days" : `Every ${formatDays(rule.days)}`;
  return `${dayPart} · ${rule.dueTime} · ${formatWeeks(rule.weeks)}`;
}

export interface RuleDraftLike {
  titleTemplate: string;
  days: Weekday[];
  weeks: number[];
  excludedKeys?: string[];
}

export interface DraftOccurrence {
  week: number;
  day: Weekday;
  key: string;
  date: Date;
}

/** All (week, day) occurrences for a draft rule, sorted by date. */
export function buildOccurrences(
  semester: Semester,
  weeks: number[],
  days: Weekday[],
  excludedKeys: string[] = [],
): DraftOccurrence[] {
  const excluded = new Set(excludedKeys);
  const sortedWeeks = normalizeSortedWeeks(weeks).filter(
    (week) => week >= 1 && week <= semester.teachingWeeks,
  );
  const sortedDays = normalizeSortedDays(days);

  const occurrences: DraftOccurrence[] = [];
  for (const week of sortedWeeks) {
    for (const day of sortedDays) {
      const key = occurrenceKey(week, day);
      if (excluded.has(key)) continue;
      occurrences.push({
        week,
        day,
        key,
        date: dateForTeachingWeekday(semester, week, day),
      });
    }
  }

  occurrences.sort(
    (a, b) => a.date.getTime() - b.date.getTime() || a.week - b.week || a.day - b.day,
  );
  return occurrences;
}

export interface TitlePreview extends DraftOccurrence {
  title: string;
}

/** Renders the first `limit` generated titles for a draft rule. */
export function previewRuleTitles(
  template: string,
  semester: Semester,
  module: Module | null,
  weeks: number[],
  days: Weekday[],
  excludedKeys: string[] = [],
  limit = 3,
): TitlePreview[] {
  return buildOccurrences(semester, weeks, days, excludedKeys)
    .slice(0, limit)
    .map((occurrence, index) => ({
      ...occurrence,
      title: renderTitle(template, {
        module,
        week: occurrence.week,
        date: occurrence.date,
        n: index + 1,
      }),
    }));
}

/** Example title for a saved rule (rendered with week 1). */
export function ruleExampleTitle(
  semester: Semester | null,
  rule: Pick<AutomationRule, "titleTemplate" | "days">,
  module: Module | null,
): string {
  const sortedDays = normalizeSortedDays(rule.days);
  const day: Weekday = sortedDays[0] ?? 1;
  const date = semester ? dateForTeachingWeekday(semester, 1, day) : new Date();
  return renderTitle(rule.titleTemplate, { module, week: 1, date, n: 1 });
}

export interface RuleTaskStats {
  total: number;
  done: number;
  open: number;
}

/** Counts tasks generated by a rule (matched by their stable sourceRef). */
export function ruleTaskStats(ruleId: ID, tasks: Task[]): RuleTaskStats {
  const prefix = `rule:${ruleId}:`;
  let total = 0;
  let done = 0;
  for (const task of tasks) {
    if (!task.sourceRef || !task.sourceRef.startsWith(prefix)) continue;
    total += 1;
    if (task.status === "done") done += 1;
  }
  return { total, done, open: total - done };
}

export interface ApplyRuleResult {
  created: number;
  updated: number;
  deleted: number;
}

/**
 * Ids of duplicate automation tasks that share the same rule sourceRef.
 * Keeps one task per ref (preferring a completed one). Guards against two
 * materialisations racing for the same rule, e.g. UI apply + global runner.
 */
export function findDuplicateRuleTaskIds(tasks: Task[]): ID[] {
  const kept = new Map<string, Task>();
  const duplicates: ID[] = [];
  for (const task of tasks) {
    if (!task.sourceRef || !task.sourceRef.startsWith("rule:")) continue;
    const current = kept.get(task.sourceRef);
    if (!current) {
      kept.set(task.sourceRef, task);
      continue;
    }
    if (current.status !== "done" && task.status === "done") {
      kept.set(task.sourceRef, task);
      duplicates.push(current.id);
    } else {
      duplicates.push(task.id);
    }
  }
  return duplicates;
}

/** Splits a materialise result into created vs updated vs deleted counts. */
export function summarizeRuleChanges(
  existing: Task[],
  toUpsert: Task[],
  toDelete: ID[],
): ApplyRuleResult {
  const existingIds = new Set(existing.map((task) => task.id));
  let created = 0;
  let updated = 0;
  for (const task of toUpsert) {
    if (existingIds.has(task.id)) updated += 1;
    else created += 1;
  }
  return { created, updated, deleted: toDelete.length };
}

/** Toast copy for a materialisation result, e.g. "Created 13 tasks". */
export function formatRuleChangeToast(result: ApplyRuleResult): string | null {
  const { created, updated, deleted } = result;
  const tasks = (n: number) => `${n} task${n === 1 ? "" : "s"}`;

  if (created > 0 && updated === 0 && deleted === 0) return `Created ${tasks(created)}`;
  if (updated > 0 && created === 0 && deleted === 0) return `Updated ${tasks(updated)}`;
  if (deleted > 0 && created === 0 && updated === 0) return `Removed ${tasks(deleted)}`;

  const parts: string[] = [];
  if (created > 0) parts.push(`created ${tasks(created)}`);
  if (updated > 0) parts.push(`updated ${tasks(updated)}`);
  if (deleted > 0) parts.push(`removed ${tasks(deleted)}`);
  if (parts.length === 0) return null;

  const sentence = parts.join(", ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
