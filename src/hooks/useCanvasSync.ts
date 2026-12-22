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
  CanvasSettings,
  CanvasSyncResponse,
  ID,
  Module,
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
 * Drops courseMap entries that point outside `validModuleIds` (e.g. after a
 * module was deleted). "__ignore__" and "" (not linked) markers stay.
 */
export function sanitizeCourseMap(
  courseMap: Record<string, ID>,
  validModuleIds: Set<ID>,
): Record<string, ID> {
  const next: Record<string, ID> = {};
  for (const [key, value] of Object.entries(courseMap)) {
    if (value === IGNORE_COURSE || value === "" || validModuleIds.has(value)) next[key] = value;
  }
  return next;
}

export function useCanvasSync(): UseCanvasSyncValue {
  const data = useData();
  const { semester } = useSemester();
  const { getSnapshot, bulkUpsertTasks, saveCanvasPending, updateSettings } = data;
  const ai = useAiAvailable();
  const watcher = useAnnouncementWatcher();
  const similar = useSimilarTasks();
  const summaries = useCanvasSummaries();

  const [syncing, setSyncing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CanvasSyncResult | null>(null);

  const sync = useCallback(
    async (overrides?: Partial<CanvasSettings>): Promise<CanvasSyncStats | null> => {
      const canvas: CanvasSettings = { ...getSnapshot().settings.canvas, ...overrides };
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

        // Always read the store again after an await: the user may have changed
        // things, and this component may be gone.
        const read = () => {
          const snapshot = getSnapshot();
          const inSemester = snapshot.modules.filter((mod) => mod.semesterId === semester.id);
          const modules = inSemester.filter((mod) => !mod.archived);
          const savedMap = snapshot.settings.canvas.courseMap ?? {};
          return {
            snapshot,
            modules,
            // Mappings to other semesters' modules are ignored here, but kept when saving.
            courseMap: sanitizeCourseMap(savedMap, new Set(inSemester.map((mod) => mod.id))),
            savedMap: sanitizeCourseMap(savedMap, new Set(snapshot.modules.map((mod) => mod.id))),
            tasks: snapshot.tasks.filter((task) => task.semesterId === semester.id),
            pending: snapshot.canvasPending.filter((item) => item.semesterId === semester.id),
          };
        };

        const fetched = read();
        const mergeInput = filterIgnoredItems(raw, fetched.courseMap);
        const { toUpsert, pendingUpsert, pendingRemove, stats } = mergeCanvas(
          mergeInput,
          {
            semesterId: semester.id,
            semester: fetched.snapshot.semesters.find((s) => s.id === semester.id) ?? semester,
            modules: fetched.modules,
            tasks: fetched.snapshot.tasks,
            pending: fetched.snapshot.canvasPending,
            courseMap: fetched.courseMap,
            includeEvents,
            now: new Date(),
            excludedRefs: fetched.snapshot.settings.canvas.excludedRefs,
          },
        );

        // Both apply locally at once, so nothing can change between them.
        await Promise.all([
          bulkUpsertTasks(toUpsert),
          saveCanvasPending(pendingUpsert, pendingRemove),
        ]);

        const merged = read();
        await updateSettings({
          canvas: {
            courseMap: withAutoMatches(raw.courses, merged.modules, merged.savedMap),
            lastSyncAt: new Date().toISOString(),
          },
        });

        const { courseMap, modules, tasks: semesterTasks, pending: pendingNow } = read();
        const review = pendingNow.length;

        if (Array.isArray(raw.announcements)) {
          // A failure here leaves them unread for the next sync.
          void watcher
            .analyse(mergeInput.announcements ?? [], {
              courseMap: withAutoMatches(raw.courses, modules, courseMap),
              tasks: semesterTasks,
              pending: pendingNow,
            })
            .catch(() => undefined);
        }
        void summaries.summarise(pendingNow).catch(() => undefined);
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
      getSnapshot,
      semester,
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
  const synced = data.synced;
  const token = data.settings.canvas.token;
  const lastSyncAt = data.settings.canvas.lastSyncAt ?? null;
  const semesterId = semester?.id ?? null;

  useEffect(() => {
    if (!ready || !synced || ai.loading || !token || !semesterId || attemptedRef.current) return;
    const last = lastSyncAt ? Date.parse(lastSyncAt) : NaN;
    if (Number.isFinite(last) && Date.now() - last < AUTO_SYNC_INTERVAL_MS) {
      attemptedRef.current = true;
      return;
    }
    attemptedRef.current = true;
    void sync();
  }, [ready, synced, ai.loading, token, lastSyncAt, semesterId, sync]);
}
