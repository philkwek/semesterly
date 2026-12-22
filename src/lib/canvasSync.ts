// Merging Canvas LMS payloads into Semesterly tasks.

import type {
  CanvasCourseDTO,
  CanvasSyncResponse,
  ID,
  Module,
  Task,
  TaskKind,
} from "@/lib/types";
import { idFromSourceRef } from "@/lib/id";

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
  if (courseMap) {
    const override = courseMap[String(course.id)];
    if (override) return override;
  }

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
  created: number;
  updated: number;
  unchanged: number;
}

export interface MergeCanvasContext {
  semesterId: ID;
  modules: Module[];
  tasks: Task[];
  courseMap?: Record<string, ID>;
  includeEvents: boolean;
  now: Date;
  /** sourceRefs the user deleted; never recreated. */
  excludedRefs?: string[];
}

export interface MergeCanvasResult {
  toUpsert: Task[];
  stats: CanvasMergeStats;
}

/**
 * Merges Canvas assignments (and optionally calendar events) into tasks.
 * Existing tasks are matched by sourceRef and keep user-controlled fields
 * (id, status, focusDate, subtasks, notes, priority, reminder, createdAt) and
 * any field listed in `userEdited` ("due" also covers `start` and `allDay`) —
 * except that a submitted assignment marks the task done. Refs in
 * `excludedRefs` with no existing task are skipped.
 */
export function mergeCanvas(
  resp: CanvasSyncResponse,
  ctx: MergeCanvasContext,
): MergeCanvasResult {
  const nowIso = ctx.now.toISOString();
  const stats: CanvasMergeStats = { created: 0, updated: 0, unchanged: 0 };
  const toUpsert: Task[] = [];

  const courseToModule = new Map<number, ID | null>();
  for (const course of resp.courses) {
    courseToModule.set(course.id, matchCourseToModule(course, ctx.modules, ctx.courseMap));
  }
  const moduleForCourse = (courseId: number | null | undefined): ID | null => {
    if (courseId === null || courseId === undefined) return null;
    return courseToModule.get(courseId) ?? null;
  };

  const excluded = new Set(ctx.excludedRefs);
  const byRef = new Map<string, Task>();
  for (const task of ctx.tasks) {
    if (task.sourceRef && !byRef.has(task.sourceRef)) byRef.set(task.sourceRef, task);
  }

  // ---- Assignments ----
  for (const assignment of resp.assignments) {
    const ref = `canvas:assignment:${assignment.id}`;
    const prev = byRef.get(ref);
    const kind: TaskKind = assignment.kind === "quiz" ? "quiz" : "assignment";
    const moduleId = moduleForCourse(assignment.courseId);
    const title = assignment.name;
    const due = assignment.dueAt ?? null;

    if (!prev) {
      if (excluded.has(ref)) continue;
      const submitted = assignment.submitted;
      const task: Task = {
        id: idFromSourceRef(ref),
        semesterId: ctx.semesterId,
        moduleId,
        title,
        notes: assignment.description ?? "",
        kind,
        status: submitted ? "done" : "todo",
        priority: 3,
        due,
        allDay: false,
        subtasks: [],
        source: "canvas",
        sourceRef: ref,
        createdAt: nowIso,
        updatedAt: nowIso,
        ...(submitted ? { completedAt: nowIso } : {}),
      };
      toUpsert.push(task);
      byRef.set(ref, task);
      stats.created++;
      continue;
    }

    const next: Task = { ...prev };
    const edited = new Set(prev.userEdited);
    let changed = false;

    if (!edited.has("title") && (prev.title ?? "") !== title) {
      next.title = title;
      changed = true;
    }
    if (!edited.has("due") && (prev.due ?? null) !== due) {
      next.due = due;
      changed = true;
    }
    if (!edited.has("moduleId") && (prev.moduleId ?? null) !== moduleId) {
      next.moduleId = moduleId;
      changed = true;
    }
    if (assignment.submitted && prev.status !== "done") {
      next.status = "done";
      next.completedAt = nowIso;
      changed = true;
    }

    if (changed) {
      next.updatedAt = nowIso;
      toUpsert.push(next);
      byRef.set(ref, next);
      stats.updated++;
    } else {
      stats.unchanged++;
    }
  }

  // ---- Events ----
  if (ctx.includeEvents) {
    for (const event of resp.events) {
      const ref = `canvas:event:${event.id}`;
      const prev = byRef.get(ref);
      const moduleId = moduleForCourse(event.courseId);
      const title = event.title;
      const due = event.endAt ?? event.startAt;
      const start = event.startAt;
      const allDay = event.allDay;

      if (!prev) {
        if (excluded.has(ref)) continue;
        const task: Task = {
          id: idFromSourceRef(ref),
          semesterId: ctx.semesterId,
          moduleId,
          title,
          notes: "",
          kind: "event",
          status: "todo",
          priority: 3,
          due,
          allDay,
          start,
          subtasks: [],
          source: "canvas",
          sourceRef: ref,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        toUpsert.push(task);
        byRef.set(ref, task);
        stats.created++;
        continue;
      }

      const next: Task = { ...prev };
      const edited = new Set(prev.userEdited);
      let changed = false;

      if (!edited.has("title") && (prev.title ?? "") !== title) {
        next.title = title;
        changed = true;
      }
      if (!edited.has("due") && (prev.due ?? null) !== due) {
        next.due = due;
        changed = true;
      }
      if (!edited.has("due") && (prev.start ?? null) !== start) {
        next.start = start;
        changed = true;
      }
      if (!edited.has("due") && prev.allDay !== allDay) {
        next.allDay = allDay;
        changed = true;
      }
      if (!edited.has("moduleId") && (prev.moduleId ?? null) !== moduleId) {
        next.moduleId = moduleId;
        changed = true;
      }

      if (changed) {
        next.updatedAt = nowIso;
        toUpsert.push(next);
        byRef.set(ref, next);
        stats.updated++;
      } else {
        stats.unchanged++;
      }
    }
  }

  return { toUpsert, stats };
}
