// Turns AI outline extraction items into reviewable draft tasks: resolves
// DateRefs, derives priority/notes from weight, builds stable sourceRefs,
// flags duplicates of existing tasks and orders by due date. Pure.

import type { AiSemesterContext, OutlineItem } from "@/lib/ai/contract";
import { resolveDateRef } from "@/lib/ai/dateRef";
import type { NewTask } from "@/data/contract";
import type { ID, ISODateTime, Module, Priority, Task, TaskKind } from "@/lib/types";

export interface OutlineDraft {
  key: string;
  title: string;
  kind: TaskKind;
  priority: Priority;
  due: ISODateTime | null;
  allDay: boolean;
  weightPercent: number | null;
  sourceQuote: string;
  notes: string;
  sourceRef: string;
  duplicateOfTaskId: ID | null;
  selected: boolean;
}

const MAX_SLUG_CHARS = 60;
const MIN_CONTAINMENT_CHARS = 6;
const DUPLICATE_WINDOW_MS = 36 * 60 * 60 * 1000;

function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_CHARS)
    .replace(/-+$/g, "");
  return slug || "item";
}

function uniqueSlug(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  const slug = `${base}-${n}`;
  used.add(slug);
  return slug;
}

function priorityFor(kind: TaskKind, weight: number | null): Priority {
  if (weight !== null) {
    if (weight >= 20) return 1;
    if (weight >= 10) return 2;
    return 3;
  }
  return kind === "exam" ? 2 : 3;
}

function notesFor(weight: number | null): string {
  if (!weight) return "";
  return `Worth ${weight}% of the grade.`;
}

function normaliseTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function titlesMatch(a: string, b: string): boolean {
  const na = normaliseTitle(a);
  const nb = normaliseTitle(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const shorter = na.length <= nb.length ? na : nb;
  const longer = na.length <= nb.length ? nb : na;
  if (shorter.length < MIN_CONTAINMENT_CHARS) return false;
  const idx = longer.indexOf(shorter);
  if (idx === -1) return false;
  const endsWithDigit = /\d$/.test(shorter);
  const nextChar = longer[idx + shorter.length];
  if (endsWithDigit && nextChar !== undefined && /\d/.test(nextChar)) {
    return false;
  }
  return true;
}

function duesMatch(a: ISODateTime | null, b: ISODateTime | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false;
  return Math.abs(ta - tb) <= DUPLICATE_WINDOW_MS;
}

function findDuplicate(
  sourceRef: string,
  title: string,
  due: ISODateTime | null,
  moduleId: ID,
  tasks: Task[],
): ID | null {
  for (const task of tasks) {
    if (task.moduleId !== moduleId) continue;
    if (task.sourceRef === sourceRef) return task.id;
    if (titlesMatch(task.title, title) && duesMatch(task.due, due)) return task.id;
  }
  return null;
}

function dueMs(due: ISODateTime | null): number | null {
  if (due === null) return null;
  const ms = Date.parse(due);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Builds draft tasks from AI outline items. Slugs are assigned in input
 * order; the result is sorted by due ascending with undated drafts last.
 */
export function buildOutlineDrafts(
  items: OutlineItem[],
  ctx: { semester: AiSemesterContext; module: Module; tasks: Task[]; now: Date },
): OutlineDraft[] {
  const usedSlugs = new Set<string>();
  const drafts: OutlineDraft[] = [];

  for (const item of items) {
    const { due, allDay } = resolveDateRef(ctx.semester, item.date, ctx.now);
    const weight = item.weightPercent;
    const slug = uniqueSlug(slugify(item.title), usedSlugs);
    const sourceRef = `ai:outline:${ctx.module.id}:${slug}`;
    const duplicateOfTaskId = findDuplicate(
      sourceRef,
      item.title,
      due,
      ctx.module.id,
      ctx.tasks,
    );

    drafts.push({
      key: sourceRef,
      title: item.title,
      kind: item.kind,
      priority: priorityFor(item.kind, weight),
      due,
      allDay,
      weightPercent: weight,
      sourceQuote: item.sourceQuote,
      notes: notesFor(weight),
      sourceRef,
      duplicateOfTaskId,
      // Past deadlines start unticked: importing mid-semester shouldn't add a pile of overdue tasks.
      selected: duplicateOfTaskId === null && due !== null && Date.parse(due) >= ctx.now.getTime(),
    });
  }

  return drafts
    .map((draft, index) => ({ draft, index }))
    .sort((a, b) => {
      const ta = dueMs(a.draft.due);
      const tb = dueMs(b.draft.due);
      if (ta === null && tb === null) return a.index - b.index;
      if (ta === null) return 1;
      if (tb === null) return -1;
      if (ta !== tb) return ta - tb;
      return a.index - b.index;
    })
    .map((entry) => entry.draft);
}

/** Converts a draft into the input accepted by the data layer's addTask. */
export function draftToNewTask(
  draft: OutlineDraft,
  ctx: { semesterId: ID; moduleId: ID },
): NewTask {
  return {
    semesterId: ctx.semesterId,
    moduleId: ctx.moduleId,
    title: draft.title,
    notes: draft.notes,
    kind: draft.kind,
    status: "todo",
    priority: draft.priority,
    due: draft.due,
    allDay: draft.allDay,
    start: null,
    focusDate: null,
    subtasks: [],
    source: "manual",
    sourceRef: draft.sourceRef,
    completedAt: null,
  };
}
