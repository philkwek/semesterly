"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { useSemester } from "@/hooks/useSemester";
import {
  appendSeen,
  buildSuggestions,
  mergeInbox,
  pickAnnouncements,
  taskContextFor,
} from "@/lib/ai/announcementWatch";
import { aiPost } from "@/lib/ai/client";
import type {
  AnnouncementAiRequest,
  AnnouncementAiResponse,
  AiSemesterContext,
} from "@/lib/ai/contract";
import { toAiSemesterContext } from "@/lib/ai/dateRef";
import type {
  AnnouncementSuggestion,
  CanvasAnnouncementDTO,
  ID,
  ISODateTime,
  Module,
  Semester,
  Task,
} from "@/lib/types";

/** Matches IGNORE_COURSE in useCanvasSync (kept local to avoid a circular import). */
const IGNORED_COURSE = "__ignore__";

const ANALYSE_CONCURRENCY = 3;

/** Shared lock across all mounted useAnnouncementWatcher instances. */
let watcherRunning = false;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local datetime with the UTC offset, e.g. "2027-01-15T14:03:00+08:00". */
function toLocalIsoDateTime(d: Date): ISODateTime {
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  return `${date}T${time}${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

export interface AnnouncementWatcherContext {
  seen: number[] | undefined;
  inbox: AnnouncementSuggestion[] | undefined;
  courseMap: Record<string, string>;
  modules: Module[];
  tasks: Task[];
  semester: Semester | null;
  now: Date;
  force?: boolean;
}

export interface AnnouncementWatcherDeps {
  post: (req: AnnouncementAiRequest) => Promise<AnnouncementAiResponse>;
}

export interface AnnouncementWatcherResult {
  seen: number[];
  inbox: AnnouncementSuggestion[];
  added: number;
}

function isIgnoredCourse(
  announcement: CanvasAnnouncementDTO,
  courseMap: Record<string, string>,
): boolean {
  return courseMap[String(announcement.courseId)] === IGNORED_COURSE;
}

/**
 * Pure async runner for the AI Canvas announcement watcher. Picks unseen
 * announcements (or all of them with `force`), analyses them with limited
 * concurrency and returns the updated seen ids, inbox and added count.
 * Announcements whose request fails are left unseen so the next sync retries.
 */
export async function runAnnouncementWatcher(
  announcements: CanvasAnnouncementDTO[],
  ctx: AnnouncementWatcherContext,
  deps: AnnouncementWatcherDeps,
): Promise<AnnouncementWatcherResult> {
  let toAnalyse: CanvasAnnouncementDTO[];
  let initialSeen: number[];
  if (ctx.force) {
    toAnalyse = [...announcements];
    initialSeen = announcements.map((announcement) => announcement.id);
  } else {
    const picked = pickAnnouncements(announcements, ctx.seen, ctx.now);
    toAnalyse = picked.toAnalyse;
    initialSeen = picked.markSeen;
  }

  const marked = new Set<number>(initialSeen);
  const candidates: CanvasAnnouncementDTO[] = [];
  for (const announcement of toAnalyse) {
    if (isIgnoredCourse(announcement, ctx.courseMap)) {
      marked.add(announcement.id);
      continue;
    }
    candidates.push(announcement);
  }
  for (const announcement of announcements) {
    if (isIgnoredCourse(announcement, ctx.courseMap)) marked.add(announcement.id);
  }

  const moduleById = new Map<ID, Module>(ctx.modules.map((mod) => [mod.id, mod]));
  const moduleFor = (
    announcement: CanvasAnnouncementDTO,
  ): { moduleId: ID | null; moduleCode: string | null } => {
    const mapped = ctx.courseMap[String(announcement.courseId)];
    if (!mapped || mapped === IGNORED_COURSE) {
      return { moduleId: null, moduleCode: null };
    }
    const mod = moduleById.get(mapped);
    if (!mod) return { moduleId: null, moduleCode: null };
    return { moduleId: mod.id, moduleCode: mod.code };
  };

  const semester: AiSemesterContext | null = ctx.semester
    ? toAiSemesterContext(ctx.semester)
    : null;
  const now: ISODateTime = toLocalIsoDateTime(ctx.now);
  const suggestionsByIndex: AnnouncementSuggestion[][] = candidates.map(() => []);
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= candidates.length) return;

      const announcement = candidates[index];
      const { moduleId, moduleCode } = moduleFor(announcement);
      const request: AnnouncementAiRequest = {
        announcement: {
          title: announcement.title,
          message: announcement.message,
          postedAt: announcement.postedAt,
        },
        moduleCode,
        tasks: taskContextFor(ctx.tasks, moduleId, ctx.now),
        semester,
        now,
      };

      try {
        const response = await deps.post(request);
        suggestionsByIndex[index] = buildSuggestions(response.changes, {
          announcement,
          moduleId,
          tasks: ctx.tasks,
          semester: ctx.semester,
          now: ctx.now,
        });
      } catch {
        marked.delete(announcement.id);
      }
    }
  };

  const workerCount = Math.min(ANALYSE_CONCURRENCY, candidates.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const allSuggestions = suggestionsByIndex.flat();
  return {
    seen: appendSeen(ctx.seen, [...marked]),
    inbox: mergeInbox(ctx.inbox, allSuggestions),
    added: allSuggestions.length,
  };
}

export interface UseAnnouncementWatcherValue {
  analyse: (
    announcements: CanvasAnnouncementDTO[],
    opts?: { force?: boolean; courseMap?: Record<string, string>; tasks?: Task[] },
  ) => Promise<number>;
  running: boolean;
}

/**
 * React wrapper around runAnnouncementWatcher. Keeps the latest settings,
 * modules, tasks and semester in refs so a long-running analysis never writes
 * stale settings back, and merges new suggestions into the latest inbox.
 */
export function useAnnouncementWatcher(): UseAnnouncementWatcherValue {
  const data = useData();
  const { semester, modules, tasks } = useSemester();
  const ai = useAiAvailable();
  const { settings, updateSettings } = data;

  const [running, setRunning] = useState(false);

  const latestRef = useRef({
    canvas: settings.canvas,
    modules,
    tasks,
    semester,
    aiEnabled: ai.enabled,
  });

  useEffect(() => {
    latestRef.current = {
      canvas: settings.canvas,
      modules,
      tasks,
      semester,
      aiEnabled: ai.enabled,
    };
  }, [settings.canvas, modules, tasks, semester, ai.enabled]);

  const analyse = useCallback(
    async (
      announcements: CanvasAnnouncementDTO[],
      opts?: { force?: boolean; courseMap?: Record<string, string>; tasks?: Task[] },
    ): Promise<number> => {
      if (watcherRunning) return 0;
      const current = latestRef.current;
      if (!current.aiEnabled || announcements.length === 0) return 0;

      watcherRunning = true;
      setRunning(true);
      try {
        const startInbox = current.canvas.announcementInbox;
        const result = await runAnnouncementWatcher(
          announcements,
          {
            seen: current.canvas.seenAnnouncementIds,
            inbox: startInbox,
            courseMap: opts?.courseMap ?? current.canvas.courseMap ?? {},
            modules: current.modules,
            tasks: opts?.tasks ?? current.tasks,
            semester: current.semester,
            now: new Date(),
            force: opts?.force,
          },
          {
            post: (req) =>
              aiPost<AnnouncementAiRequest, AnnouncementAiResponse>(
                "/api/ai/announcement",
                req,
              ),
          },
        );

        const startIds = new Set((startInbox ?? []).map((suggestion) => suggestion.id));
        const newSuggestions = result.inbox.filter(
          (suggestion) => !startIds.has(suggestion.id),
        );
        const latestCanvas = latestRef.current.canvas;
        const seen = appendSeen(latestCanvas.seenAnnouncementIds, result.seen);
        const inbox = mergeInbox(latestCanvas.announcementInbox, newSuggestions);

        await updateSettings({
          canvas: {
            seenAnnouncementIds: seen,
            announcementInbox: inbox,
          },
        });
        latestRef.current = {
          ...latestRef.current,
          canvas: {
            ...latestCanvas,
            seenAnnouncementIds: seen,
            announcementInbox: inbox,
          },
        };
        return result.added;
      } finally {
        watcherRunning = false;
        setRunning(false);
      }
    },
    [updateSettings],
  );

  return useMemo(() => ({ analyse, running }), [analyse, running]);
}
