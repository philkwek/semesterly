// Pure reminder planning logic for Web Push and in-app notifications.
// Keeps the per-reminder documents computed on the client and diffed against
// what is already stored in Firestore, so unchanged reminders cause no writes
// and a sent reminder stays marked as sent until its fire time moves.

import type { Module, ReminderByKind, Task, TaskReminderItem } from "@/lib/types";
import { formatDueNotification } from "@/lib/dates";

// Re-exported for convenience so UI/data code can import settings helpers here.
export {
  defaultReminderByKind,
  migrateReminderSettings,
  normalizeTaskReminder,
} from "@/lib/reminderSettings";

export interface ReminderDoc {
  /** Firestore document id: `${taskId}:b${minutes}` or `${taskId}:a${fireAt}` (legacy docs use taskId). */
  id: string;
  taskId: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Epoch ms when the reminder should fire (due/start - minutes, or a fixed time). */
  fireAt: number;
  /** The task's due ISO datetime, as stored on the task (empty when none). */
  due: string;
  sent: boolean;
  sentAt?: number | null;
}

/** Reminders whose fire time passed more than this long ago are dropped. */
export const REMINDER_GRACE_MS = 10 * 60_000;

/** The push sender retries an unsent reminder for this long after its fire time. */
export const STALE_AFTER_MS = 6 * 60 * 60_000;

const NOTE_BODY_MAX = 120;

/** Where tapping a reminder goes: the Tasks page with this task opened. */
export function taskUrl(taskId: string): string {
  return `/tasks?task=${encodeURIComponent(taskId)}`;
}

/**
 * Which reminder items apply to a task: an explicit `off`/`custom` override
 * wins (even when the task's kind is disabled); otherwise the task kind's
 * default setting applies.
 */
export function resolveTaskReminderItems(
  task: Task,
  reminders: ReminderByKind,
): TaskReminderItem[] {
  const override = task.reminder;
  if (override?.mode === "off") return [];
  if (override?.mode === "custom") return override.items ?? [];
  const setting = reminders[task.kind];
  if (!setting?.enabled) return [];
  return setting.offsets.map((minutes) => ({ type: "before", minutes }));
}

function noteSummary(notes: string): string {
  const line = (notes ?? "")
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  if (!line) return "Reminder";
  return line.length > NOTE_BODY_MAX ? line.slice(0, NOTE_BODY_MAX).trimEnd() : line;
}

export function computeReminders(
  tasks: Task[],
  modules: Module[],
  reminders: ReminderByKind,
  now: Date,
  /** How late a reminder may still be returned. In-app notifications use a longer window. */
  graceMs: number = REMINDER_GRACE_MS,
): ReminderDoc[] {
  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const nowMs = now.getTime();
  const result: ReminderDoc[] = [];
  const seenIds = new Set<string>();

  for (const t of tasks) {
    if (t.status === "done") continue;

    // Events are anchored to their start (falling back to due); other tasks to due.
    const anchor = t.kind === "event" ? t.start ?? t.due ?? null : t.due ?? null;
    const anchorIso = anchor ?? "";
    const anchorMs = anchor ? Date.parse(anchor) : Number.NaN;

    const items = resolveTaskReminderItems(t, reminders);
    if (items.length === 0) continue;

    const mod = t.moduleId ? moduleById.get(t.moduleId) : undefined;
    const title = mod ? `${mod.code} · ${t.title}` : t.title;

    for (const item of items) {
      let id: string;
      let fireAt: number;
      let body: string;

      if (item.type === "before") {
        if (!anchor) continue;
        if (Number.isNaN(anchorMs) || anchorMs <= nowMs) continue;
        fireAt = anchorMs - item.minutes * 60_000;
        if (!Number.isFinite(fireAt)) continue;
        id = `${t.id}:b${item.minutes}`;
        // Relative to when the push arrives (not sync time), so the text is right
        // on delivery and stays stable across syncs (no needless rewrites).
        body = formatDueNotification(anchorIso, new Date(fireAt));
      } else {
        fireAt = Date.parse(item.at);
        if (!Number.isFinite(fireAt)) continue;
        id = `${t.id}:a${fireAt}`;
        const dueMs = t.due ? Date.parse(t.due) : Number.NaN;
        if (t.due && !Number.isNaN(dueMs) && dueMs > fireAt) {
          body = formatDueNotification(t.due, new Date(fireAt));
        } else {
          body = noteSummary(t.notes);
        }
      }

      if (fireAt < nowMs - graceMs) continue;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      result.push({
        id,
        taskId: t.id,
        title,
        body,
        url: taskUrl(t.id),
        tag: `${id}@${anchorIso}`,
        fireAt,
        due: t.due ?? "",
        sent: false,
      });
    }
  }

  return result;
}

/**
 * Reminders the push sender may still deliver. Pass to diffReminders so it does
 * not delete overdue docs; these are never used to create or rewrite docs.
 */
export function computeRetryableReminders(
  tasks: Task[],
  modules: Module[],
  reminders: ReminderByKind,
  now: Date,
): ReminderDoc[] {
  // Computed as of the oldest retryable moment, so a task that is now past due still counts.
  return computeReminders(tasks, modules, reminders, new Date(now.getTime() - STALE_AFTER_MS), 0);
}

export interface ReminderDiff {
  upsert: ReminderDoc[];
  /** ids of existing reminders that are no longer desired. */
  remove: string[];
}

/**
 * Effective document id of a stored reminder. Legacy docs (created before
 * per-reminder ids) have no `id` field; their Firestore doc id was the taskId.
 */
function reminderId(reminder: ReminderDoc): string {
  return reminder.id ?? reminder.taskId;
}

export function diffReminders(
  desired: ReminderDoc[],
  existing: ReminderDoc[],
  retryable: ReminderDoc[] = [],
): ReminderDiff {
  const existingById = new Map(existing.map((r) => [reminderId(r), r]));
  const desiredIds = new Set(desired.map((r) => reminderId(r)));

  const retryableFireAt = new Map(retryable.map((r) => [reminderId(r), r.fireAt]));

  const remove: string[] = [];
  const removedLegacy: ReminderDoc[] = [];
  for (const e of existing) {
    const id = reminderId(e);
    if (!desiredIds.has(id)) {
      // Overdue but not delivered yet: leave the doc for the push sender.
      if (!e.sent && retryableFireAt.get(id) === e.fireAt) continue;
      remove.push(id);
      if (!id.includes(":")) removedLegacy.push(e);
    }
  }

  const upsert: ReminderDoc[] = [];
  for (const d of desired) {
    const id = reminderId(d);
    const e = existingById.get(id);
    if (!e) {
      // After deploying per-item ids, a legacy doc for the same task/fire time
      // is replaced by a new id. Carry its delivered state over so an already
      // pushed reminder is not delivered twice.
      const legacy = removedLegacy.find(
        (candidate) =>
          candidate.taskId === d.taskId &&
          candidate.fireAt === d.fireAt &&
          candidate.sent === true,
      );
      upsert.push(
        legacy ? { ...d, sent: true, sentAt: legacy.sentAt } : { ...d },
      );
      continue;
    }

    const fireAtChanged = e.fireAt !== d.fireAt;
    const contentChanged =
      e.title !== d.title ||
      e.body !== d.body ||
      e.url !== d.url ||
      e.tag !== d.tag ||
      e.due !== d.due;

    if (!fireAtChanged && !contentChanged) continue;

    if (fireAtChanged) {
      upsert.push({ ...d, sent: false, sentAt: null });
    } else {
      // Only presentation text changed: preserve the delivery state.
      upsert.push({ ...d, sent: e.sent, sentAt: e.sentAt });
    }
  }

  return { upsert, remove };
}
