// Pure helpers for the AI duplicate check: build batches of pending Canvas
// items and candidate existing tasks, and run them with limited concurrency.

import type { SimilarAiRequest, SimilarAiResponse } from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import { createTaskMatcher } from "@/lib/taskMatch";
import type {
  CanvasPendingItem,
  ID,
  ISODateTime,
  Module,
  Task,
} from "@/lib/types";

const SIMILAR_CONCURRENCY = 3;

export interface SimilarBatchItem {
  id: ID;
  updatedAt: ISODateTime;
  /** Identifies the item and candidate list that were compared. */
  key: string;
}

export interface SimilarBatch {
  request: SimilarAiRequest;
  items: SimilarBatchItem[];
}

export interface SimilarResult {
  id: ID;
  updatedAt: ISODateTime;
  key: string;
  /** null when nothing matched. */
  taskId: ID | null;
}

export interface SimilarTasksInput {
  pending: CanvasPendingItem[];
  tasks: Task[];
  modules: Module[];
}

export interface SimilarCheckDeps {
  post: (req: SimilarAiRequest) => Promise<SimilarAiResponse>;
  onResult: (results: SimilarResult[]) => void | Promise<void>;
}

/** Small FNV-1a string hash, base36 for a short stable key. */
function hashString(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function dueMs(due: ISODateTime | null | undefined): number | null {
  if (!due) return null;
  const ms = Date.parse(due);
  return Number.isFinite(ms) ? ms : null;
}

/** Hash of what was compared: the item's fields and every candidate task. */
function keyFor(item: CanvasPendingItem, candidates: Task[]): string {
  const sorted = [...candidates].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const parts = [
    item.title,
    item.kind,
    item.due ?? "",
    item.moduleId ?? "",
    ...sorted.map((task) => `${task.id}\u0000${task.title}\u0000${task.due ?? ""}`),
  ];
  return hashString(parts.join("\u0001"));
}

/** Closest candidates to any item due, undated last, original order on ties. */
function pickCandidates(candidates: Task[], items: CanvasPendingItem[]): Task[] {
  const itemDues = items
    .map((item) => dueMs(item.due))
    .filter((ms): ms is number => ms !== null);

  const ranked = candidates.map((task, index) => {
    const ms = dueMs(task.due);
    let distance: number;
    if (ms === null) {
      distance = Infinity;
    } else if (itemDues.length === 0) {
      distance = 0;
    } else {
      distance = Math.min(...itemDues.map((itemMs) => Math.abs(ms - itemMs)));
    }
    return { task, index, distance };
  });

  ranked.sort((a, b) => {
    if (a.distance === b.distance) return a.index - b.index;
    return a.distance - b.distance;
  });

  return ranked.slice(0, AI_LIMITS.similarMaxTasks).map((entry) => entry.task);
}

/**
 * Builds duplicate-check batches for one semester's pending items. Items the
 * rule matcher already flags are skipped, and so are items whose stored similar
 * key matches the current one. Items are grouped by module (null = all tasks)
 * and chunked to the per-call item limit.
 */
export function buildSimilarBatches({ pending, tasks, modules }: SimilarTasksInput): SimilarBatch[] {
  const matcher = createTaskMatcher(tasks);
  const moduleCodeById = new Map<ID, string>(modules.map((mod) => [mod.id, mod.code]));

  const groups = new Map<ID | null, CanvasPendingItem[]>();
  for (const item of pending) {
    if (matcher(item).length > 0) continue;
    const group = groups.get(item.moduleId);
    if (group) group.push(item);
    else groups.set(item.moduleId, [item]);
  }

  const batches: SimilarBatch[] = [];
  for (const [moduleId, groupItems] of groups) {
    const candidates =
      moduleId === null ? tasks : tasks.filter((task) => task.moduleId === moduleId);
    if (candidates.length === 0) continue;

    // The key covers every candidate before the 40 cap, so a full list does not
    // make the check rerun while its contents change.
    const fresh: Array<{ item: CanvasPendingItem; key: string }> = [];
    for (const item of groupItems) {
      const key = keyFor(item, candidates);
      if (item.similar?.key === key) continue;
      fresh.push({ item, key });
    }
    if (fresh.length === 0) continue;

    const moduleCode = moduleId === null ? null : moduleCodeById.get(moduleId) ?? null;
    for (let start = 0; start < fresh.length; start += AI_LIMITS.similarMaxItems) {
      const chunk = fresh.slice(start, start + AI_LIMITS.similarMaxItems);
      const chunkItems = chunk.map((entry) => entry.item);
      const picked = pickCandidates(candidates, chunkItems);
      batches.push({
        request: {
          moduleCode,
          items: chunkItems.map((item) => ({
            id: item.id,
            title: item.title,
            kind: item.kind,
            due: item.due,
          })),
          tasks: picked.map((task) => ({
            id: task.id,
            title: task.title,
            kind: task.kind,
            due: task.due,
          })),
        },
        items: chunk.map(({ item, key }) => ({
          id: item.id,
          updatedAt: item.updatedAt,
          key,
        })),
      });
    }
  }
  return batches;
}

/**
 * Runs the batches through `post`, at most 3 at a time. Each successful batch
 * reports one result per item; a failed batch is skipped silently so the next
 * sync retries it.
 */
export async function runSimilarCheck(
  batches: SimilarBatch[],
  { post, onResult }: SimilarCheckDeps,
): Promise<void> {
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= batches.length) return;

      const batch = batches[index];
      try {
        const response = await post(batch.request);
        const taskByItem = new Map(
          response.matches.map((match) => [match.itemId, match.taskId]),
        );
        const results: SimilarResult[] = batch.items.map((entry) => ({
          id: entry.id,
          updatedAt: entry.updatedAt,
          key: entry.key,
          taskId: taskByItem.get(entry.id) ?? null,
        }));
        await onResult(results);
      } catch {
        // Skipped: the next sync retries this batch.
      }
    }
  };

  const workerCount = Math.min(SIMILAR_CONCURRENCY, batches.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
}
