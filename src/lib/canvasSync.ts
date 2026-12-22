// Merging Canvas LMS payloads: updates to tasks already imported, and new items
// for the pending list the user reviews.

import type {
  CanvasCourseDTO,
  CanvasPendingItem,
  CanvasSyncResponse,
  ID,
  ISODateTime,
  Module,
  Semester,
  SyncedTaskField,
  Task,
  TaskKind,
} from "@/lib/types";
import { semesterEnd } from "@/lib/academic";
import { calendarDayDiff, combineDateTime, parseISODate, startOfDay, toISODate } from "@/lib/dates";
import { idFromSourceRef } from "@/lib/id";

/** Special courseMap value: skip this Canvas course's assignments, events and announcements. */
export const IGNORE_COURSE = "__ignore__";

const MODULE_CODE_RE =
  /(?<![A-Za-z0-9])(?:[A-Za-z]{2,5}-)?[A-Za-z]{2,4}\d{4}[A-Za-z]{0,2}(?![A-Za-z0-9])/;

/**
 * Extracts the first NUS/NTU/SMU-style module code from free text,
 * e.g. "CS2040S", "GEN2050Y", "COR-IS1702", "MA1521". Uppercased.
 */
export function extractModuleCode(text: string): string | null {
  if (!text) return null;
  const match = MODULE_CODE_RE.exec(text);
  return match ? match[0].toUpperCase() : null;
}

/**
 * Resolves which local module a Canvas course belongs to.
 * Override map first, then canvasCourseId, then module code equality.
 */
export function matchCourseToModule(
  course: CanvasCourseDTO,
  modules: Module[],
  courseMap?: Record<string, ID>,
): ID | null {
  // An empty string is the user's "Not linked", so it must not auto-match.
  const override = courseMap?.[String(course.id)];
  if (override !== undefined) return override || null;

  const byCanvasId = modules.find((m) => m.canvasCourseId === course.id);
  if (byCanvasId) return byCanvasId.id;

  const rawCode =
    course.moduleCode ??
    extractModuleCode(course.courseCode) ??
    extractModuleCode(course.name);
  if (rawCode) {
    const target = rawCode.trim().toUpperCase();
    const byCode = modules.find((m) => m.code.trim().toUpperCase() === target);
    if (byCode) return byCode.id;
  }

  return null;
}

export interface CanvasMergeStats {
  /** New items added to the pending list. */
  added: number;
  /** Existing tasks updated. */
  updated: number;
  /** Existing tasks left as they were. */
  unchanged: number;
}

export interface MergeCanvasContext {
  semesterId: ID;
  /** The active semester. New items dated well outside it are left for theirs. */
  semester?: Semester;
  modules: Module[];
  /** Tasks of every semester: Canvas also returns other semesters' courses. */
  tasks: Task[];
  /** Pending items of every semester. */
  pending?: CanvasPendingItem[];
  courseMap?: Record<string, ID>;
  includeEvents: boolean;
  now: Date;
  /** sourceRefs the user deleted or dismissed; never suggested again. */
  excludedRefs?: string[];
}

export interface MergeCanvasResult {
  /** Existing tasks to update. New items never become tasks here. */
  toUpsert: Task[];
  /** Pending items to add or refresh. */
  pendingUpsert: CanvasPendingItem[];
  /** Pending items that are no longer waiting. */
  pendingRemove: ID[];
  stats: CanvasMergeStats;
}

/** One assignment or event, in task terms. */
interface CanvasItem {
  ref: string;
  courseId: number | null;
  moduleId: ID | null;
  title: string;
  notes: string;
  kind: TaskKind;
  due: ISODateTime | null;
  allDay: boolean;
  /** Events only. */
  start?: ISODateTime;
  submitted: boolean;
}

const SEMESTER_MARGIN_DAYS = 7;

function outsideSemester(due: ISODateTime, semester: Semester): boolean {
  const date = new Date(due);
  return (
    calendarDayDiff(parseISODate(semester.startDate), date) < -SEMESTER_MARGIN_DAYS ||
    calendarDayDiff(semesterEnd(semester), date) > SEMESTER_MARGIN_DAYS
  );
}

/** 23:59 on the last day of an all-day event. Canvas may end it at the next midnight. */
function allDayDue(startAt: ISODateTime, endAt: ISODateTime | null): ISODateTime {
  let end = new Date(endAt ?? startAt);
  if (end > new Date(startAt) && end.getTime() === startOfDay(end).getTime()) {
    end = new Date(end.getTime() - 1);
  }
  return combineDateTime(toISODate(end), "23:59");
}

function readItems(
  resp: CanvasSyncResponse,
  ctx: Pick<MergeCanvasContext, "modules" | "courseMap" | "includeEvents">,
): CanvasItem[] {
  const courseToModule = new Map<number, ID | null>();
  for (const course of resp.courses) {
    courseToModule.set(course.id, matchCourseToModule(course, ctx.modules, ctx.courseMap));
  }
  const moduleForCourse = (courseId: number | null): ID | null =>
    courseId === null ? null : courseToModule.get(courseId) ?? null;

  const items: CanvasItem[] = resp.assignments.map((assignment) => ({
    ref: `canvas:assignment:${assignment.id}`,
    courseId: assignment.courseId ?? null,
    moduleId: moduleForCourse(assignment.courseId ?? null),
    title: assignment.name,
    notes: assignment.description ?? "",
    kind: assignment.kind === "quiz" ? "quiz" : "assignment",
    due: assignment.dueAt ?? null,
    allDay: false,
    submitted: assignment.submitted,
  }));
  if (ctx.includeEvents) {
    for (const event of resp.events) {
      items.push({
        ref: `canvas:event:${event.id}`,
        courseId: event.courseId ?? null,
        moduleId: moduleForCourse(event.courseId ?? null),
        title: event.title,
        notes: "",
        kind: "event",
        due:
          event.allDay && event.startAt
            ? allDayDue(event.startAt, event.endAt)
            : event.endAt ?? event.startAt,
        allDay: event.allDay,
        start: event.startAt,
        submitted: false,
      });
    }
  }
  return items;
}

/** An imported task brought up to date, or null when nothing changed. */
function updateTask(prev: Task, item: CanvasItem, nowIso: string): Task | null {
  const next: Task = { ...prev };
  const edited = new Set(prev.userEdited);
  let changed = false;

  if (!edited.has("title") && (prev.title ?? "") !== item.title) {
    next.title = item.title;
    changed = true;
  }
  if (!edited.has("due") && (prev.due ?? null) !== item.due) {
    next.due = item.due;
    changed = true;
  }
  if (item.start !== undefined && !edited.has("due")) {
    if ((prev.start ?? null) !== item.start) {
      next.start = item.start;
      changed = true;
    }
    if (prev.allDay !== item.allDay) {
      next.allDay = item.allDay;
      changed = true;
    }
  }
  if (!edited.has("moduleId") && (prev.moduleId ?? null) !== item.moduleId) {
    next.moduleId = item.moduleId;
    changed = true;
  }
  if (item.submitted && prev.status !== "done") {
    next.status = "done";
    next.completedAt = nowIso;
    changed = true;
  }
  if (!changed) return null;
  next.updatedAt = nowIso;
  return next;
}

/** A linked task keeps everything the user typed; only a submission marks it done. */
function updateLinkedTask(prev: Task, item: CanvasItem, nowIso: string): Task | null {
  if (!item.submitted || prev.status === "done") return null;
  return { ...prev, status: "done", completedAt: nowIso, updatedAt: nowIso };
}

function newPending(item: CanvasItem, semesterId: ID, nowIso: string): CanvasPendingItem {
  return {
    id: idFromSourceRef(item.ref),
    ref: item.ref,
    courseId: item.courseId,
    semesterId,
    moduleId: item.moduleId,
    title: item.title,
    notes: item.notes,
    kind: item.kind,
    priority: 3,
    due: item.due,
    allDay: item.allDay,
    ...(item.start !== undefined ? { start: item.start } : {}),
    submitted: item.submitted,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/** A pending item with Canvas's latest values, or null when nothing changed. */
function refreshPending(
  prev: CanvasPendingItem,
  item: CanvasItem,
  nowIso: string,
): CanvasPendingItem | null {
  const edited = new Set<SyncedTaskField>(prev.userEdited);
  const next: CanvasPendingItem = {
    ...prev,
    courseId: item.courseId,
    title: edited.has("title") ? prev.title : item.title,
    moduleId: edited.has("moduleId") ? prev.moduleId : item.moduleId,
    kind: edited.has("kind") ? prev.kind : item.kind,
    notes: item.notes,
    submitted: item.submitted,
  };
  if (!edited.has("due")) {
    next.due = item.due;
    next.allDay = item.allDay;
    if (item.start !== undefined) next.start = item.start;
  }
  const keys = [
    "courseId", "title", "moduleId", "kind", "notes", "submitted", "due", "allDay", "start",
  ] as const;
  if (keys.every((key) => (prev[key] ?? null) === (next[key] ?? null))) return null;
  const matchKeys = ["title", "moduleId", "kind", "due", "allDay", "start"] as const;
  if (matchKeys.some((key) => (prev[key] ?? null) !== (next[key] ?? null))) {
    delete next.similar;
  }
  next.updatedAt = nowIso;
  return next;
}

/**
 * Merges Canvas assignments (and optionally calendar events). Nothing new
 * becomes a task: it goes to the pending list for the user to review.
 *
 * - Imported tasks are matched by sourceRef and keep user-controlled fields
 *   (id, status, focusDate, subtasks, notes, priority, reminder, createdAt) and
 *   any field listed in `userEdited` ("due" also covers `start` and `allDay`),
 *   except that a submitted assignment marks the task done.
 * - Linked tasks (`canvasRefs`) are only ever marked done.
 * - Pending items are refreshed, except for fields the user edited. Those gone
 *   from Canvas are dropped unless edited.
 * - Refs in `excludedRefs`, and refs already used in another semester, are skipped.
 * - New items dated outside the semester are skipped. An unedited item waiting in
 *   another semester moves to this one when its date falls inside it.
 */
export function mergeCanvas(
  resp: CanvasSyncResponse,
  ctx: MergeCanvasContext,
): MergeCanvasResult {
  const nowIso = ctx.now.toISOString();
  const stats: CanvasMergeStats = { added: 0, updated: 0, unchanged: 0 };
  const excluded = new Set(ctx.excludedRefs);
  const pending = ctx.pending ?? [];

  // Latest version of each task, so two Canvas items can update the same one.
  const tasks = new Map(ctx.tasks.map((task) => [task.id, task]));
  const imported = new Map<string, ID>();
  const linked = new Map<string, ID>();
  // The active semester's tasks win when a ref somehow appears twice.
  const ordered = [
    ...ctx.tasks.filter((task) => task.semesterId === ctx.semesterId),
    ...ctx.tasks.filter((task) => task.semesterId !== ctx.semesterId),
  ];
  for (const task of ordered) {
    if (task.sourceRef && !imported.has(task.sourceRef)) imported.set(task.sourceRef, task.id);
    for (const ref of task.canvasRefs ?? []) {
      if (!linked.has(ref)) linked.set(ref, task.id);
    }
  }

  const pendingByRef = new Map(pending.map((item) => [item.ref, item]));
  const changedTasks = new Map<ID, Task>();
  const pendingUpsert = new Map<string, CanvasPendingItem>();
  const seen = new Set<string>();

  for (const item of readItems(resp, ctx)) {
    if (seen.has(item.ref)) continue;
    seen.add(item.ref);

    const importedId = imported.get(item.ref);
    const taskId = importedId ?? linked.get(item.ref);
    const prev = taskId !== undefined ? tasks.get(taskId) : undefined;
    if (prev) {
      if (prev.semesterId !== ctx.semesterId) continue;
      const next =
        importedId !== undefined
          ? updateTask(prev, item, nowIso)
          : updateLinkedTask(prev, item, nowIso);
      if (next) {
        tasks.set(next.id, next);
        changedTasks.set(next.id, next);
        stats.updated++;
      } else {
        stats.unchanged++;
      }
      continue;
    }
    if (excluded.has(item.ref)) continue;

    const waiting = pendingByRef.get(item.ref);
    const outside =
      item.due !== null && ctx.semester !== undefined && outsideSemester(item.due, ctx.semester);
    if (!waiting) {
      if (outside) continue;
      pendingUpsert.set(item.ref, newPending(item, ctx.semesterId, nowIso));
      stats.added++;
    } else if (waiting.semesterId === ctx.semesterId) {
      const next = refreshPending(waiting, item, nowIso);
      if (next) pendingUpsert.set(item.ref, next);
    } else if (ctx.semester && item.due !== null && !outside && !waiting.userEdited?.length) {
      const moved = { ...waiting, semesterId: ctx.semesterId, updatedAt: nowIso };
      // The duplicate check compared it with the other semester's tasks.
      delete moved.similar;
      pendingUpsert.set(item.ref, refreshPending(moved, item, nowIso) ?? moved);
    }
  }

  const pendingRemove = pending
    .filter((item) => {
      if (imported.has(item.ref) || linked.has(item.ref) || excluded.has(item.ref)) return true;
      if (item.semesterId !== ctx.semesterId) return false;
      if (item.courseId !== null && ctx.courseMap?.[String(item.courseId)] === IGNORE_COURSE) {
        return true;
      }
      if (!ctx.includeEvents && item.ref.startsWith("canvas:event:")) return true;
      return !seen.has(item.ref) && !item.userEdited?.length;
    })
    .map((item) => item.id);

  return {
    toUpsert: [...changedTasks.values()],
    pendingUpsert: [...pendingUpsert.values()],
    pendingRemove,
    stats,
  };
}
