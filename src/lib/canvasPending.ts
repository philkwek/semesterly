// Pending Canvas items: editing them during review and turning them into tasks.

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

/** The task a pending item becomes. It stays a Canvas task, so sync keeps it up to date. */
export function pendingToTask(item: CanvasPendingItem, nowIso: string): Task {
  return {
    id: item.id,
    semesterId: item.semesterId,
    moduleId: item.moduleId,
    title: item.title,
    notes: item.notes,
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
  // The AI compared the old values.
  if (edited.some((field) => field !== "priority")) delete next.similar;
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
