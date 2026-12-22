// Output validator for the duplicate check: maps the model's i*/t* labels back
// to real ids and drops unusable matches. Pure; imports only types and the
// shared title-number check.

import type {
  AnnouncementTaskContext,
  SimilarAiRequest,
  SimilarAiResponse,
} from "@/lib/ai/contract";
import { numbersConflict } from "@/lib/taskMatch";
import { isRecord } from "./validate";

/**
 * Validates a duplicate-check model reply: accepts { matches: [...] } or a bare
 * array. Maps labels back to the request's ids, dropping unknown labels,
 * duplicate items and pairs whose title numbers conflict. Missing matches
 * count as an empty list.
 */
export function validateSimilarResponse(
  raw: unknown,
  req: SimilarAiRequest,
): SimilarAiResponse | string {
  let rawMatches: unknown[];
  if (Array.isArray(raw)) {
    rawMatches = raw;
  } else if (isRecord(raw)) {
    if (raw.matches === undefined) {
      rawMatches = [];
    } else if (Array.isArray(raw.matches)) {
      rawMatches = raw.matches;
    } else {
      return 'Similar response must be {"matches":[...]}';
    }
  } else {
    return 'Similar response must be {"matches":[...]} or an array';
  }

  const itemByLabel = new Map<string, AnnouncementTaskContext>();
  req.items.forEach((item, index) => itemByLabel.set(`i${index + 1}`, item));
  const taskByLabel = new Map<string, AnnouncementTaskContext>();
  req.tasks.forEach((task, index) => taskByLabel.set(`t${index + 1}`, task));

  const matches: SimilarAiResponse["matches"] = [];
  const seenItems = new Set<string>();
  for (const candidate of rawMatches) {
    if (!isRecord(candidate)) continue;
    if (typeof candidate.item !== "string" || typeof candidate.task !== "string") continue;
    const item = itemByLabel.get(candidate.item.trim());
    const task = taskByLabel.get(candidate.task.trim());
    if (!item || !task) continue;
    if (numbersConflict(item.title, task.title)) continue;
    if (seenItems.has(item.id)) continue;
    seenItems.add(item.id);
    matches.push({ itemId: item.id, taskId: task.id });
  }
  return { matches };
}
