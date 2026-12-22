"use client";

import { useMemo } from "react";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { createTaskMatcher } from "@/lib/taskMatch";
import type { ID, Task } from "@/lib/types";
import {
  groupReview,
  similarTasksFor,
  type ReviewGroups,
} from "./canvasReview";

export interface CanvasReviewData {
  groups: ReviewGroups;
  total: number;
  flaggedCount: number;
}

/** Active semester's pending Canvas items, grouped and matched once per data change. */
export function useCanvasReview(): CanvasReviewData {
  const { canvasPending, tasks: allTasks } = useData();
  const { semester, tasks, now } = useSemester();

  const semesterId = semester?.id ?? null;
  const pending = useMemo(
    () =>
      semesterId === null
        ? []
        : canvasPending.filter((item) => item.semesterId === semesterId),
    [canvasPending, semesterId],
  );
  const matcher = useMemo(() => createTaskMatcher(tasks), [tasks]);
  const tasksById = useMemo(() => {
    const map = new Map<ID, Task>();
    for (const task of allTasks) map.set(task.id, task);
    return map;
  }, [allTasks]);
  const entries = useMemo(
    () =>
      pending.map((item) => ({
        item,
        similar: similarTasksFor(item, matcher, tasksById),
      })),
    [pending, matcher, tasksById],
  );
  const groups = useMemo(() => groupReview(entries, now), [entries, now]);

  return useMemo(
    () => ({
      groups,
      total: entries.length,
      flaggedCount: groups.flagged.length,
    }),
    [groups, entries.length],
  );
}
