// Pure deadline-reminder planning logic for Web Push.
// Keeps the per-task reminder document computed on the client and diffed
// against what is already stored in Firestore, so unchanged reminders cause
// no writes and a sent reminder stays marked as sent until its fire time moves.

import type { Module, Task } from "@/lib/types";
import { formatDueNotification } from "@/lib/dates";

export interface ReminderDoc {
  taskId: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Epoch ms when the push should be sent (due - minutesBefore). */
  fireAt: number;
  /** The task's due ISO datetime, as stored on the task. */
  due: string;
  sent: boolean;
  sentAt?: number | null;
}

/** Reminders whose fire time passed more than this long ago are dropped. */
export const REMINDER_GRACE_MS = 10 * 60_000;

export function computeReminders(
  tasks: Task[],
  modules: Module[],
  minutesBefore: number,
  now: Date,
): ReminderDoc[] {
  if (minutesBefore <= 0) return [];

  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const nowMs = now.getTime();
  const leadMs = minutesBefore * 60_000;
  const reminders: ReminderDoc[] = [];

  for (const t of tasks) {
    if (!t.due) continue;
    if (t.status === "done") continue;
    if (t.kind === "event") continue;

    const dueMs = new Date(t.due).getTime();
    if (Number.isNaN(dueMs)) continue;

    const fireAt = dueMs - leadMs;
    if (fireAt < nowMs - REMINDER_GRACE_MS) continue;
    if (dueMs <= nowMs) continue;

    const mod = t.moduleId ? moduleById.get(t.moduleId) : undefined;
    const title = mod ? `${mod.code} · ${t.title}` : t.title;

    reminders.push({
      taskId: t.id,
      title,
      // Relative to when the push arrives (not sync time), so the text is right
      // on delivery and stays stable across syncs (no needless rewrites).
      body: formatDueNotification(t.due, new Date(fireAt)),
      url: "/tasks",
      tag: `${t.id}@${t.due}`,
      fireAt,
      due: t.due,
      sent: false,
    });
  }

  return reminders;
}

export interface ReminderDiff {
  upsert: ReminderDoc[];
  /** taskIds of existing reminders that are no longer desired. */
  remove: string[];
}

export function diffReminders(
  desired: ReminderDoc[],
  existing: ReminderDoc[],
): ReminderDiff {
  const existingByTask = new Map(existing.map((r) => [r.taskId, r]));
  const desiredIds = new Set(desired.map((r) => r.taskId));

  const remove: string[] = [];
  for (const e of existing) {
    if (!desiredIds.has(e.taskId)) remove.push(e.taskId);
  }

  const upsert: ReminderDoc[] = [];
  for (const d of desired) {
    const e = existingByTask.get(d.taskId);
    if (!e) {
      upsert.push({ ...d });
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
