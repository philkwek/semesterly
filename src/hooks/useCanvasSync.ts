"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { useAnnouncementWatcher } from "@/hooks/useAnnouncementWatcher";
import { useCanvasSummaries } from "@/hooks/useCanvasSummaries";
import { useSemester } from "@/hooks/useSemester";
import { useSimilarTasks } from "@/hooks/useSimilarTasks";
import { semesterEnd } from "@/lib/academic";
import {
  IGNORE_COURSE,
  matchCourseToModule,
  mergeCanvas,
} from "@/lib/canvasSync";
import { toISODate } from "@/lib/dates";
import type {
  CanvasCourseDTO,
  CanvasPendingItem,
  CanvasSettings,
  CanvasSyncResponse,
  ID,
  Module,
  Task,
} from "@/lib/types";

/** Re-exported for existing imports; lives in canvasSync with the merge. */
export { IGNORE_COURSE };

/** Auto-sync runs on app load when the last sync is older than this. */
export const AUTO_SYNC_INTERVAL_MS = 30 * 60_000;

const DEFAULT_CANVAS_URL = "https://canvas.nus.edu.sg";

export interface CanvasSyncStats {
  review: number;
  updated: number;
}

export interface CanvasSyncResult extends CanvasSyncStats {
  /** All courses returned by Canvas (used for the course mapping table). */
  courses: CanvasCourseDTO[];
}

export interface UseCanvasSyncValue {
  sync: (overrides?: Partial<CanvasSettings>) => Promise<CanvasSyncStats | null>;
  syncing: boolean;
  lastError: string | null;
  lastResult: CanvasSyncResult | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCanvasSyncResponse(value: unknown): value is CanvasSyncResponse {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value.courses) &&
    Array.isArray(value.assignments) &&
    Array.isArray(value.events) &&
    typeof value.fetchedAt === "string"
  );
}

function errorMessageFrom(raw: unknown, fallback: string): string {
  if (isRecord(raw) && typeof raw.message === "string" && raw.message.trim().length > 0) {
    return raw.message;
  }
  return fallback;
}

/**
 * Removes assignments, events and announcements that belong to ignored courses.
 * The course list itself is kept so the mapping UI can still show (and
 * un-ignore) the course.
 */
export function filterIgnoredItems(
  resp: CanvasSyncResponse,
  courseMap: Record<string, ID>,
): CanvasSyncResponse {
  const ignored = new Set<number>();
  for (const course of resp.courses) {
    if (courseMap[String(course.id)] === IGNORE_COURSE) ignored.add(course.id);
  }
  if (ignored.size === 0) return resp;

  return {
    ...resp,
    assignments: resp.assignments.filter((a) => !ignored.has(a.courseId)),
    events: resp.events.filter(
      (e) => e.courseId === null || !ignored.has(e.courseId),
    ),
    ...(resp.announcements
      ? { announcements: resp.announcements.filter((a) => !ignored.has(a.courseId)) }
      : {}),
  };
}

/**
 * Fills in courseMap entries for courses that are not mapped yet (new courses
 * only — user choices, including "__ignore__", are always preserved).
 */
export function withAutoMatches(
  courses: CanvasCourseDTO[],
  modules: Module[],
  courseMap: Record<string, ID>,
): Record<string, ID> {
  const next: Record<string, ID> = { ...courseMap };
  for (const course of courses) {
    const key = String(course.id);
    if (next[key] !== undefined) continue;
    const matched = matchCourseToModule(course, modules, undefined);
    if (matched) next[key] = matched;
  }
  return next;
}

/**
 * Drops courseMap entries that point at modules which no longer exist (e.g.
 * after a module was deleted). "__ignore__" markers and valid module ids stay.
 */
function sanitizeCourseMap(
  courseMap: Record<string, ID>,
  validModuleIds: Set<ID>,
): Record<string, ID> {
  const next: Record<string, ID> = {};
  for (const [key, value] of Object.entries(courseMap)) {
    if (value === IGNORE_COURSE || validModuleIds.has(value)) next[key] = value;
  }
  return next;
}

export function useCanvasSync(): UseCanvasSyncValue {
  const data = useData();
  const { semester, modules, allModules } = useSemester();
  const { settings, bulkUpsertTasks, saveCanvasPending, updateSettings } = data;
  const ai = useAiAvailable();
  const watcher = useAnnouncementWatcher();
  const similar = useSimilarTasks();
  const summaries = useCanvasSummaries();

  const [syncing, setSyncing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CanvasSyncResult | null>(null);

  // Read after the fetch, so tasks edited or deleted mid-sync are respected.
  const latestRef = useRef({
    tasks: data.tasks,
    canvasPending: data.canvasPending,
    excludedRefs: settings.canvas.excludedRefs,
  });
  useEffect(() => {
    latestRef.current = {
      tasks: data.tasks,
      canvasPending: data.canvasPending,
      excludedRefs: settings.canvas.excludedRefs,
    };
  }, [data.tasks, data.canvasPending, settings.canvas.excludedRefs]);

  const sync = useCallback(
    async (overrides?: Partial<CanvasSettings>): Promise<CanvasSyncStats | null> => {
      const canvas: CanvasSettings = { ...settings.canvas, ...overrides };
      const token = canvas.token?.trim() ?? "";
      const baseUrl = canvas.baseUrl?.trim() || DEFAULT_CANVAS_URL;

      if (!token) {
        setLastError("Add a Canvas access token first.");
        return null;
      }
      if (!semester) {
        setLastError("Create a semester before syncing Canvas.");
        return null;
      }

      const validModuleIds = new Set<ID>(allModules.map((mod) => mod.id));
      const courseMap: Record<string, ID> = sanitizeCourseMap(
        canvas.courseMap ?? {},
        validModuleIds,
      );
      const includeEvents = canvas.includeEvents ?? true;

      setSyncing(true);
      setLastError(null);

      try {
        const response = await fetch("/api/canvas/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            baseUrl,
            token,
            includeEvents,
            start: semester.startDate,
            end: toISODate(semesterEnd(semester)),
            includeAnnouncements: ai.enabled,
            announcementsSince: semester.startDate,
          }),
        });

        const raw: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            errorMessageFrom(raw, `Canvas sync failed (${response.status}).`),
          );
        }
        if (!isCanvasSyncResponse(raw)) {
          throw new Error("Canvas sync returned an unexpected response.");
        }

        const mergeInput = filterIgnoredItems(raw, courseMap);
        const latest = latestRef.current;
        const { toUpsert, pendingUpsert, pendingRemove, stats } = mergeCanvas(
          mergeInput,
          {
            semesterId: semester.id,
            modules,
            tasks: latest.tasks,
            pending: latest.canvasPending,
            courseMap,
            includeEvents,
            now: new Date(),
            excludedRefs: latest.excludedRefs,
          },
        );

        await bulkUpsertTasks(toUpsert);
        await saveCanvasPending(pendingUpsert, pendingRemove);

        const pendingById = new Map<ID, CanvasPendingItem>(
          latest.canvasPending.map((item) => [item.id, item]),
        );
        for (const id of pendingRemove) pendingById.delete(id);
        for (const item of pendingUpsert) pendingById.set(item.id, item);
        const pendingNow = Array.from(pendingById.values()).filter(
          (item) => item.semesterId === semester.id,
        );
        const review = pendingNow.length;

        const byId = new Map<ID, Task>(
          latest.tasks
            .filter((task) => task.semesterId === semester.id)
            .map((task) => [task.id, task]),
        );
        for (const task of toUpsert) byId.set(task.id, task);
        const semesterTasks = Array.from(byId.values());

        const nextCourseMap = withAutoMatches(raw.courses, modules, courseMap);
        const lastSyncAt = new Date().toISOString();
        await updateSettings({
          canvas: { baseUrl, courseMap: nextCourseMap, lastSyncAt },
        });

        if (Array.isArray(raw.announcements)) {
          void watcher.analyse(mergeInput.announcements ?? [], {
            courseMap: nextCourseMap,
            tasks: semesterTasks,
            pending: pendingNow,
          });
        }
        void summaries.summarise(pendingNow);
        void similar.check({ pending: pendingNow, tasks: semesterTasks, modules });

        setLastResult({
          review,
          updated: stats.updated,
          courses: raw.courses,
        });

        return { review, updated: stats.updated };
      } catch (error) {
        setLastError(
          error instanceof Error && error.message
            ? error.message
            : "Canvas sync failed. Check your connection and try again.",
        );
        return null;
      } finally {
        setSyncing(false);
      }
    },
    [
      settings.canvas,
      semester,
      modules,
      allModules,
      bulkUpsertTasks,
      saveCanvasPending,
      updateSettings,
      ai.enabled,
      watcher,
      similar,
      summaries,
    ],
  );

  return { sync, syncing, lastError, lastResult };
}

/**
 * Runs Canvas sync once when the app loads if a token is saved and the last
 * sync is older than 30 minutes. Mount once (e.g. in the app shell/layout).
 */
export function useAutoCanvasSync(): void {
  const data = useData();
  const { semester } = useSemester();
  const { sync } = useCanvasSync();
  const ai = useAiAvailable();
  const attemptedRef = useRef(false);

  const ready = data.ready;
  const token = data.settings.canvas.token;
  const lastSyncAt = data.settings.canvas.lastSyncAt ?? null;
  const semesterId = semester?.id ?? null;

  useEffect(() => {
    if (!ready || ai.loading || !token || !semesterId || attemptedRef.current) return;
    const last = lastSyncAt ? Date.parse(lastSyncAt) : NaN;
    if (Number.isFinite(last) && Date.now() - last < AUTO_SYNC_INTERVAL_MS) {
      attemptedRef.current = true;
      return;
    }
    attemptedRef.current = true;
    void sync();
  }, [ready, ai.loading, token, lastSyncAt, semesterId, sync]);
}
