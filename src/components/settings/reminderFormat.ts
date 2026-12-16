// Formatting and normalisation helpers for per-task-type reminder settings.

import { MAX_REMINDERS } from "@/lib/types";

export interface ReminderPreset {
  minutes: number;
  label: string;
}

/** Preset lead times offered when adding a reminder, in minutes before due. */
export const REMINDER_PRESETS: ReminderPreset[] = [
  { minutes: 15, label: "15 min" },
  { minutes: 60, label: "1 hour" },
  { minutes: 180, label: "3 hours" },
  { minutes: 1440, label: "1 day" },
  { minutes: 2880, label: "2 days" },
  { minutes: 10080, label: "1 week" },
];

export type ReminderUnit = "minutes" | "hours" | "days";

const UNIT_MINUTES: Record<ReminderUnit, number> = {
  minutes: 1,
  hours: 60,
  days: 1440,
};

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
const MINUTES_PER_WEEK = 10080;

/** Formats a lead time in minutes as e.g. "15 min before", "1 day before". */
export function formatOffset(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0 min before";

  if (minutes % MINUTES_PER_WEEK === 0) {
    const weeks = minutes / MINUTES_PER_WEEK;
    return `${weeks} ${weeks === 1 ? "week" : "weeks"} before`;
  }
  if (minutes % MINUTES_PER_DAY === 0) {
    const days = minutes / MINUTES_PER_DAY;
    return `${days} ${days === 1 ? "day" : "days"} before`;
  }
  if (minutes % MINUTES_PER_HOUR === 0) {
    const hours = minutes / MINUTES_PER_HOUR;
    return `${hours} ${hours === 1 ? "hour" : "hours"} before`;
  }
  return `${minutes} min before`;
}

/** Converts a custom amount + unit into positive integer minutes, or null when invalid. */
export function customReminderMinutes(
  amount: string | number,
  unit: ReminderUnit,
): number | null {
  const value = typeof amount === "number" ? amount : Number(amount.trim());
  if (!Number.isInteger(value) || value <= 0) return null;
  const minutes = value * UNIT_MINUTES[unit];
  if (!Number.isSafeInteger(minutes) || minutes <= 0) return null;
  return minutes;
}

/** Adds an offset: unique, sorted descending, capped at MAX_REMINDERS. */
export function addReminderOffset(
  offsets: number[],
  minutes: number,
  max: number = MAX_REMINDERS,
): number[] {
  if (!Number.isInteger(minutes) || minutes <= 0) return offsets;
  const unique = new Set<number>();
  for (const value of [...offsets, minutes]) {
    if (Number.isInteger(value) && value > 0) unique.add(value);
  }
  return Array.from(unique)
    .sort((a, b) => b - a)
    .slice(0, max);
}
