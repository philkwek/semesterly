// Persists the user's Tasks view choices on this device (localStorage).
// Search text is intentionally never stored — only group/status/kind/module filters.

import type { TaskFiltersValue, TaskGroupBy, TaskStatusFilter } from "@/components/tasks";
import { KIND_META } from "@/lib/colors";
import type { TaskKind } from "@/lib/types";

export const TASK_VIEW_STORAGE_KEY = "semesterly:task-view";

export type TaskViewPrefs = Omit<TaskFiltersValue, "search">;

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

const VALID_GROUPS: readonly TaskGroupBy[] = ["week", "module"];
const VALID_STATUSES: readonly TaskStatusFilter[] = ["all", "todo", "doing", "done"];
const VALID_KINDS = Object.keys(KIND_META) as TaskKind[];

function isTaskGroupBy(value: unknown): value is TaskGroupBy {
  return typeof value === "string" && (VALID_GROUPS as readonly string[]).includes(value);
}

function isTaskStatusFilter(value: unknown): value is TaskStatusFilter {
  return typeof value === "string" && (VALID_STATUSES as readonly string[]).includes(value);
}

function isTaskKindOption(value: unknown): value is TaskKind | "all" {
  return (
    value === "all" ||
    (typeof value === "string" && (VALID_KINDS as readonly string[]).includes(value))
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item): item is string => typeof item === "string");
}

function getDefaultStorage(): Storage | undefined {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    return storage ?? undefined;
  } catch {
    // Accessing localStorage can throw (e.g. blocked storage in some browsers).
    return undefined;
  }
}

export function loadTaskViewPrefs(storage?: ReadStorage): Partial<TaskViewPrefs> | null {
  const store = storage ?? getDefaultStorage();
  if (!store) return null;

  try {
    const raw = store.getItem(TASK_VIEW_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;

    const record = parsed as Record<string, unknown>;
    const prefs: Partial<TaskViewPrefs> = {};

    if (isTaskGroupBy(record.groupBy)) prefs.groupBy = record.groupBy;
    // Legacy "due"/"none" groupings were removed.
    else if (record.groupBy === "due" || record.groupBy === "none") prefs.groupBy = "week";
    if (typeof record.nested === "boolean") prefs.nested = record.nested;
    if (typeof record.showDone === "boolean") prefs.showDone = record.showDone;
    if (isTaskStatusFilter(record.status)) prefs.status = record.status;
    // Legacy "open" filter was replaced by per-status filters.
    else if (record.status === "open") prefs.status = "all";
    if (isTaskKindOption(record.kind)) prefs.kind = record.kind;
    if (isStringArray(record.moduleIds)) prefs.moduleIds = record.moduleIds;

    return Object.keys(prefs).length > 0 ? prefs : null;
  } catch {
    return null;
  }
}

export function saveTaskViewPrefs(filters: TaskFiltersValue, storage?: WriteStorage): void {
  const store = storage ?? getDefaultStorage();
  if (!store) return;

  const prefs: TaskViewPrefs = {
    groupBy: filters.groupBy,
    nested: filters.nested,
    showDone: filters.showDone,
    status: filters.status,
    kind: filters.kind,
    moduleIds: filters.moduleIds,
  };

  try {
    store.setItem(TASK_VIEW_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // localStorage may be unavailable (private mode, quota); preferences are best effort.
  }
}
