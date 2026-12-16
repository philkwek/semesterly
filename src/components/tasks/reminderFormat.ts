// Pure helpers for the per-task reminder editor: summaries, default items,
// past-due checks and save normalisation.

import { format } from "date-fns";
import { toISODate } from "@/lib/dates";
import { formatOffset } from "@/components/settings/reminderFormat";
import {
  MAX_REMINDERS,
  type ISODateTime,
  type TaskReminder,
  type TaskReminderItem,
  type TypeReminderSetting,
} from "@/lib/types";

export type BeforeUnit = "minutes" | "hours" | "days";

/** Human label for a lead time in minutes, e.g. "1 day before" (shared with Settings). */
export function formatBeforeMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "";
  const total = Math.round(minutes);
  return total > 0 ? formatOffset(total) : "";
}

/** Human label for one custom reminder item. */
export function formatReminderItem(item: TaskReminderItem): string {
  if (item.type === "before") return formatBeforeMinutes(item.minutes);
  const date = new Date(item.at);
  if (Number.isNaN(date.getTime())) return item.at;
  return format(date, "EEE d MMM HH:mm");
}

/** Stable identity for deduping: before items by minutes, at items by instant. */
export function reminderItemKey(item: TaskReminderItem): string {
  if (item.type === "before") return `b:${item.minutes}`;
  const ms = Date.parse(item.at);
  return Number.isNaN(ms) ? `a:${item.at}` : `a:${ms}`;
}

export function hasReminderItem(
  items: TaskReminderItem[],
  item: TaskReminderItem,
): boolean {
  const key = reminderItemKey(item);
  return items.some((existing) => reminderItemKey(existing) === key);
}

/** Appends an item unless it duplicates one already present or the max is reached. */
export function addReminderItem(
  items: TaskReminderItem[],
  item: TaskReminderItem,
): TaskReminderItem[] {
  if (items.length >= MAX_REMINDERS) return items;
  if (hasReminderItem(items, item)) return items;
  return [...items, item];
}

function cloneItem(item: TaskReminderItem): TaskReminderItem {
  return item.type === "before"
    ? { type: "before", minutes: item.minutes }
    : { type: "at", at: item.at };
}

/** Dedupes items (keeping first occurrence) and caps them at MAX_REMINDERS. */
export function dedupeReminderItems(items: TaskReminderItem[]): TaskReminderItem[] {
  const seen = new Set<string>();
  const out: TaskReminderItem[] = [];
  for (const item of items) {
    if (out.length >= MAX_REMINDERS) break;
    const key = reminderItemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cloneItem(item));
  }
  return out;
}

/** Static summary shown on the collapsed Reminder control. */
export function summarizeReminder(
  reminder: TaskReminder | null | undefined,
  defaultSetting: TypeReminderSetting | undefined,
): string {
  const mode = reminder?.mode ?? "default";
  if (mode === "off") return "Off";
  if (mode === "custom") {
    const labels = (reminder?.items ?? [])
      .map(formatReminderItem)
      .filter((label) => label.length > 0);
    return labels.length > 0 ? labels.join(", ") : "None";
  }

  if (!defaultSetting?.enabled) return "Default · Off";
  const seen = new Set<number>();
  const labels: string[] = [];
  for (const offset of defaultSetting.offsets ?? []) {
    if (!Number.isFinite(offset) || offset <= 0) continue;
    const rounded = Math.round(offset);
    if (rounded <= 0 || seen.has(rounded)) continue;
    seen.add(rounded);
    labels.push(formatBeforeMinutes(rounded));
  }
  return labels.length > 0 ? `Default · ${labels.join(", ")}` : "Default · Off";
}

/** Custom items to seed the editor with when switching Default -> Custom. */
export function defaultReminderItems(
  setting: TypeReminderSetting | undefined,
): TaskReminderItem[] {
  const items: TaskReminderItem[] = [];
  for (const offset of setting?.offsets ?? []) {
    if (!Number.isFinite(offset) || offset <= 0) continue;
    const minutes = Math.round(offset);
    if (minutes <= 0) continue;
    items.push({ type: "before", minutes });
  }
  return dedupeReminderItems(items);
}

/** Loads `task.reminder` into editable state; absent/null means default. */
export function initialTaskReminder(
  reminder: TaskReminder | null | undefined,
): TaskReminder {
  if (!reminder || reminder.mode === "default") return { mode: "default", items: [] };
  if (reminder.mode === "off") return { mode: "off", items: [] };
  return { mode: "custom", items: dedupeReminderItems(reminder.items ?? []) };
}

/** Value stored on the task: null for default, otherwise the normalised override. */
export function prepareReminderForSave(reminder: TaskReminder): TaskReminder | null {
  if (reminder.mode === "default") return null;
  if (reminder.mode === "off") return { mode: "off", items: [] };
  return { mode: "custom", items: dedupeReminderItems(reminder.items) };
}

/** True when the item's fire time is before `now` (needs a due date for "before"). */
export function isReminderItemPast(
  item: TaskReminderItem,
  due: ISODateTime | null | undefined,
  now: Date,
): boolean {
  const nowMs = now.getTime();
  if (item.type === "before") {
    if (!due) return false;
    const dueMs = Date.parse(due);
    if (Number.isNaN(dueMs)) return false;
    return dueMs - item.minutes * 60_000 < nowMs;
  }
  const atMs = Date.parse(item.at);
  if (Number.isNaN(atMs)) return false;
  return atMs < nowMs;
}

/** Converts a custom amount + unit into whole minutes, or null when invalid. */
export function minutesFromAmount(amount: number, unit: BeforeUnit): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const factor = unit === "minutes" ? 1 : unit === "hours" ? 60 : 1440;
  const minutes = Math.round(amount * factor);
  return minutes > 0 ? minutes : null;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Default "at" date/time input values: the next full hour from `now`. */
export function defaultReminderAt(now: Date): { date: string; time: string } {
  const next = new Date(now.getTime());
  next.setMinutes(0, 0, 0);
  next.setHours(next.getHours() + 1);
  return {
    date: toISODate(next),
    time: `${pad2(next.getHours())}:${pad2(next.getMinutes())}`,
  };
}
