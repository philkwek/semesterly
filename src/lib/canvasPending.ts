// Pending Canvas items: editing them during review and turning them into tasks.

import { hashString } from "@/lib/hash";
import { idFromSourceRef } from "@/lib/id";
import {
  SYNCED_TASK_FIELDS,
  type CanvasPendingItem,
  type ID,
  type SyncedTaskField,
  type Task,
} from "@/lib/types";

type PendingPatch = Partial<
  Pick<CanvasPendingItem, "title" | "moduleId" | "kind" | "priority" | "due" | "allDay">
>;

/** Identifies an item's Canvas description, so a summary of an older one is noticed. */
export function descriptionKey(item: Pick<CanvasPendingItem, "notes">): string {
  return hashString(item.notes);
}

/**
 * Notes a task gets from a Canvas item: the AI summary of its description. Empty
 * without one, because the raw description is never copied into a task.
 */
export function notesFromCanvas(item: Pick<CanvasPendingItem, "notes" | "summary">): string {
  return item.summary?.key === descriptionKey(item) ? item.summary.text : "";
}

/** The task a pending item becomes. It stays a Canvas task, so sync keeps it up to date. */
export function pendingToTask(item: CanvasPendingItem, nowIso: string): Task {
  return {
    id: item.id,
    semesterId: item.semesterId,
    moduleId: item.moduleId,
    title: item.title,
    notes: notesFromCanvas(item),
    kind: item.kind,
    status: item.submitted ? "done" : "todo",
    priority: item.priority,
    due: item.due,
    allDay: item.allDay,
    ...(item.start !== undefined ? { start: item.start } : {}),
    subtasks: [],
    source: "canvas",
    sourceRef: item.ref,
    ...(item.userEdited?.length ? { userEdited: [...item.userEdited] } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
    ...(item.submitted ? { completedAt: nowIso } : {}),
  };
}

/** Applies a hand edit and records which fields sync must now leave alone. */
export function editPending(
  item: CanvasPendingItem,
  patch: PendingPatch,
  nowIso: string,
): CanvasPendingItem {
  const next: CanvasPendingItem = { ...item, ...patch };
  const changed = (field: SyncedTaskField): boolean =>
    field === "due"
      ? next.due !== item.due || next.allDay !== item.allDay
      : next[field] !== item[field];
  const edited = SYNCED_TASK_FIELDS.filter(changed);
  if (edited.length === 0) return item;
  next.userEdited = [...new Set([...(item.userEdited ?? []), ...edited])];
  next.updatedAt = nowIso;
  if (edited.includes("due")) delete next.start;
  // The AI compared the old values.
  if (edited.some((field) => field !== "priority")) delete next.similar;
  return next;
}

/** Fields a merge can fill on a task that has none. "due" also covers `start` and `allDay`. */
type FillField = "moduleId" | "due" | "notes";

function isBlank(task: Task, field: FillField): boolean {
  return field === "notes" ? task.notes.trim() === "" : task[field] === null;
}

function fillableFields(task: Task, item: CanvasPendingItem): FillField[] {
  const fields: FillField[] = ["moduleId", "due", "notes"];
  return fields.filter(
    (field) =>
      isBlank(task, field) &&
      Boolean(field === "notes" ? notesFromCanvas(item) : item[field]),
  );
}

/** Links a Canvas item to a task and fills in the details the task is missing. */
export function mergeIntoTask(task: Task, item: CanvasPendingItem, nowIso: string): Task {
  const next: Task = {
    ...task,
    canvasRefs: [...new Set([...(task.canvasRefs ?? []), item.ref])],
    updatedAt: nowIso,
  };
  for (const field of fillableFields(task, item)) {
    if (field === "moduleId") next.moduleId = item.moduleId;
    else if (field === "notes") next.notes = notesFromCanvas(item);
    else {
      next.due = item.due;
      next.allDay = item.allDay;
      if (item.start !== undefined) next.start = item.start;
    }
  }
  if (item.submitted && task.status !== "done") {
    next.status = "done";
    next.completedAt = nowIso;
  }
  return next;
}

/**
 * Takes out what mergeIntoTask filled in. `before` is the task as it was before
 * the merge. A filled detail the user has changed since then is kept.
 */
export function removeFilledDetails(task: Task, before: Task, item: CanvasPendingItem): Task {
  const removed = fillableFields(before, item).filter((field) => {
    if (field === "due") return task.due === item.due && task.allDay === item.allDay;
    if (field === "notes") return task.notes === notesFromCanvas(item);
    return task.moduleId === item.moduleId;
  });
  const undoDone = item.submitted && before.status !== "done" && task.status === "done";
  if (removed.length === 0 && !undoDone) return task;

  const next: Task = { ...task };
  for (const field of removed) {
    if (field === "moduleId") next.moduleId = before.moduleId;
    else if (field === "notes") next.notes = before.notes;
    else {
      next.due = before.due;
      next.allDay = before.allDay;
      if (before.start !== undefined) next.start = before.start;
      else delete next.start;
    }
  }
  if (undoDone) {
    next.status = before.status;
    if (before.completedAt !== undefined) next.completedAt = before.completedAt;
    else delete next.completedAt;
  }
  // The merge marked these as edited on Canvas and automation tasks.
  const userEdited = (task.userEdited ?? []).filter(
    (field) =>
      before.userEdited?.includes(field) || !removed.some((filled) => filled === field),
  );
  if (userEdited.length > 0) next.userEdited = userEdited;
  else delete next.userEdited;
  return next;
}

/** Pending items after a module is deleted: kept, but without the module. */
export function pendingWithoutModule(
  items: CanvasPendingItem[],
  moduleId: ID,
  nowIso: string,
): CanvasPendingItem[] {
  return items
    .filter((item) => item.moduleId === moduleId)
    .map((item) => {
      const next: CanvasPendingItem = { ...item, moduleId: null, updatedAt: nowIso };
      delete next.similar;
      const userEdited = (item.userEdited ?? []).filter((field) => field !== "moduleId");
      if (userEdited.length > 0) next.userEdited = userEdited;
      else delete next.userEdited;
      return next;
    });
}

/**
 * The task an announcement suggestion's `taskId` means now. A pending item was
 * suggested under its future task id, and may since have been linked instead.
 */
export function findSuggestedTask(tasks: Task[], taskId: ID): Task | undefined {
  return (
    tasks.find((task) => task.id === taskId) ??
    tasks.find((task) => task.canvasRefs?.some((ref) => idFromSourceRef(ref) === taskId))
  );
}
