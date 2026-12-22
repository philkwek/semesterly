// Pure grouping and matching for the pending Canvas review list.

import type { MatchInput } from "@/lib/taskMatch";
import { numbersConflict } from "@/lib/taskMatch";
import type { CanvasPendingItem, ID, Task } from "@/lib/types";

/** A pending item together with the tasks it probably duplicates. */
export interface ReviewEntry {
  item: CanvasPendingItem;
  similar: Task[];
}

export interface ReviewGroups {
  flagged: ReviewEntry[];
  upcoming: ReviewEntry[];
  past: ReviewEntry[];
}

type SimilarCheckItem = Pick<
  CanvasPendingItem,
  "title" | "moduleId" | "due" | "semesterId" | "similar"
>;

/**
 * Tasks an item probably duplicates: rule matches first, otherwise the AI
 * match when that task is still around in the same semester and the numbers
 * in the titles do not disagree.
 */
export function similarTasksFor(
  item: SimilarCheckItem,
  match: (item: MatchInput) => Task[],
  tasksById: ReadonlyMap<ID, Task>,
): Task[] {
  const ruleMatches = match(item);
  if (ruleMatches.length > 0) return ruleMatches;

  const taskId = item.similar?.taskId;
  if (!taskId) return [];
  const task = tasksById.get(taskId);
  if (!task || task.semesterId !== item.semesterId) return [];
  if (item.moduleId !== null && task.moduleId !== null && item.moduleId !== task.moduleId) {
    return [];
  }
  if (numbersConflict(item.title, task.title)) return [];
  return [task];
}

function dueMs(due: string | null): number {
  if (!due) return Number.POSITIVE_INFINITY;
  const ms = Date.parse(due);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

function sortByDue(entries: ReviewEntry[]): ReviewEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const ad = dueMs(a.entry.item.due);
      const bd = dueMs(b.entry.item.due);
      if (ad !== bd) return ad - bd;
      return a.index - b.index;
    })
    .map(({ entry }) => entry);
}

/** Submitted, or due before now. Undated items are not past. */
function isPastItem(
  item: Pick<CanvasPendingItem, "submitted" | "due">,
  now: Date,
): boolean {
  if (item.submitted) return true;
  if (!item.due) return false;
  const ms = Date.parse(item.due);
  return Number.isFinite(ms) && ms < now.getTime();
}

/** Splits entries into flagged, upcoming and past groups, each sorted by due. */
export function groupReview(entries: ReviewEntry[], now: Date): ReviewGroups {
  const flagged: ReviewEntry[] = [];
  const upcoming: ReviewEntry[] = [];
  const past: ReviewEntry[] = [];
  for (const entry of entries) {
    if (entry.similar.length > 0) flagged.push(entry);
    else if (isPastItem(entry.item, now)) past.push(entry);
    else upcoming.push(entry);
  }
  return {
    flagged: sortByDue(flagged),
    upcoming: sortByDue(upcoming),
    past: sortByDue(past),
  };
}

/** New items are ticked by default; past and submitted ones are not. */
export function defaultSelected(
  item: Pick<CanvasPendingItem, "submitted" | "due">,
  now: Date,
): boolean {
  return !isPastItem(item, now);
}
