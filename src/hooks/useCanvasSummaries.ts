"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { buildSummaryBatches, runSummaries } from "@/lib/ai/canvasSummaries";
import { aiPost } from "@/lib/ai/client";
import type { SummaryAiRequest, SummaryAiResponse } from "@/lib/ai/contract";
import type { CanvasPendingItem } from "@/lib/types";

/** Shared by every mounted instance, so two syncs never summarise the same items at once. */
let summariesRunning = false;

/**
 * Summarises the descriptions of pending Canvas items into point-form notes.
 * Does nothing without AI, and never throws: the next sync tries failures again.
 */
export function useCanvasSummaries(): {
  summarise: (pending: CanvasPendingItem[]) => Promise<void>;
} {
  const { setCanvasSummaries } = useData();
  const ai = useAiAvailable();

  const latestRef = useRef({ aiEnabled: ai.enabled, setCanvasSummaries });
  useEffect(() => {
    latestRef.current = { aiEnabled: ai.enabled, setCanvasSummaries };
  }, [ai.enabled, setCanvasSummaries]);

  const summarise = useCallback(async (pending: CanvasPendingItem[]): Promise<void> => {
    if (!latestRef.current.aiEnabled || summariesRunning) return;
    summariesRunning = true;
    try {
      await runSummaries(buildSummaryBatches(pending), {
        post: (req) => aiPost<SummaryAiRequest, SummaryAiResponse>("/api/ai/summary", req),
        onResult: (results) => latestRef.current.setCanvasSummaries(results),
      });
    } finally {
      summariesRunning = false;
    }
  }, []);

  return useMemo(() => ({ summarise }), [summarise]);
}
