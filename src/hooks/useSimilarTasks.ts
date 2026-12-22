"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { aiPost } from "@/lib/ai/client";
import type { SimilarAiRequest, SimilarAiResponse } from "@/lib/ai/contract";
import { buildSimilarBatches, runSimilarCheck } from "@/lib/ai/similarTasks";
import type { CanvasPendingItem, Module, Task } from "@/lib/types";

/** Shared lock and running flag across all mounted useSimilarTasks instances. */
let checkRunning = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return checkRunning;
}

function serverSnapshot(): boolean {
  return false;
}

function setCheckRunning(running: boolean): void {
  if (checkRunning === running) return;
  checkRunning = running;
  for (const listener of listeners) listener();
}

/** True while an AI duplicate check is running anywhere in the app. */
export function useSimilarCheckRunning(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);
}

export interface SimilarCheckInput {
  pending: CanvasPendingItem[];
  tasks: Task[];
  modules: Module[];
}

/**
 * Runs the AI duplicate check for pending Canvas items. Uses a module-level
 * lock so two syncs never check at once, and never throws because a failed
 * batch is retried on the next sync.
 */
export function useSimilarTasks(): { check: (input: SimilarCheckInput) => Promise<void> } {
  const { setCanvasSimilar } = useData();
  const ai = useAiAvailable();

  const latestRef = useRef({ aiEnabled: ai.enabled, setCanvasSimilar });

  useEffect(() => {
    latestRef.current = { aiEnabled: ai.enabled, setCanvasSimilar };
  }, [ai.enabled, setCanvasSimilar]);

  const check = useCallback(async (input: SimilarCheckInput): Promise<void> => {
    const latest = latestRef.current;
    if (!latest.aiEnabled || checkRunning) return;

    setCheckRunning(true);
    try {
      const batches = buildSimilarBatches(input);
      if (batches.length === 0) return;
      await runSimilarCheck(batches, {
        post: (req) => aiPost<SimilarAiRequest, SimilarAiResponse>("/api/ai/similar", req),
        onResult: (results) => latestRef.current.setCanvasSimilar(results),
      });
    } catch {
      // Never throw: failed batches are retried on the next sync.
    } finally {
      setCheckRunning(false);
    }
  }, []);

  return useMemo(() => ({ check }), [check]);
}
