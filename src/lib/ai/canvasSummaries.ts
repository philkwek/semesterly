// Pure helpers for summarising Canvas descriptions: pick the pending items that
// need a summary, batch them, and run the batches with limited concurrency.

import {
  AI_LIMITS,
  type SummaryAiRequest,
  type SummaryAiResponse,
} from "@/lib/ai/contract";
import { descriptionKey } from "@/lib/canvasPending";
import type { CanvasPendingItem, ID } from "@/lib/types";

const SUMMARY_CONCURRENCY = 3;

export interface SummaryBatch {
  request: SummaryAiRequest;
  /** descriptionKey of each item, by item id. */
  keys: Map<ID, string>;
}

export interface SummaryResult {
  id: ID;
  /** descriptionKey of the text that was summarised. */
  key: string;
  /** Point-form notes. Empty when the description had nothing useful. */
  text: string;
}

/** Batches of items whose current description has no summary yet. */
export function buildSummaryBatches(pending: CanvasPendingItem[]): SummaryBatch[] {
  const waiting = pending.filter(
    (item) => item.notes.trim() !== "" && item.summary?.key !== descriptionKey(item),
  );
  const batches: SummaryBatch[] = [];
  let current: SummaryBatch | null = null;
  let chars = 0;
  for (const item of waiting) {
    const description = item.notes.slice(0, AI_LIMITS.summaryMaxChars);
    if (
      current === null ||
      current.request.items.length >= AI_LIMITS.summaryMaxItems ||
      chars + description.length > AI_LIMITS.summaryBatchChars
    ) {
      current = { request: { items: [] }, keys: new Map() };
      batches.push(current);
      chars = 0;
    }
    current.request.items.push({ id: item.id, title: item.title, description });
    current.keys.set(item.id, descriptionKey(item));
    chars += description.length;
  }
  return batches;
}

/**
 * Runs the batches through `post`, at most 3 at a time. Items in a failed batch,
 * or left out of the reply, get no result, so the next sync tries them again.
 */
export async function runSummaries(
  batches: SummaryBatch[],
  deps: {
    post: (req: SummaryAiRequest) => Promise<SummaryAiResponse>;
    onResult: (results: SummaryResult[]) => void | Promise<void>;
  },
): Promise<void> {
  const queue = [...batches];
  const worker = async (): Promise<void> => {
    for (let batch = queue.shift(); batch; batch = queue.shift()) {
      try {
        const { summaries } = await deps.post(batch.request);
        const results: SummaryResult[] = [];
        for (const { itemId, points } of summaries) {
          const key = batch.keys.get(itemId);
          if (key === undefined) continue;
          results.push({ id: itemId, key, text: points.map((point) => `- ${point}`).join("\n") });
        }
        if (results.length > 0) await deps.onResult(results);
      } catch {
        // Skipped: the next sync tries this batch again.
      }
    }
  };
  await Promise.all(Array.from({ length: SUMMARY_CONCURRENCY }, worker));
}
