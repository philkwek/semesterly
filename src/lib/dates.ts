// Local-time date helpers for Semesterly.
// All calendar dates are interpreted in the runtime's local timezone
// (Singapore, UTC+8, no DST, for this app).

import type { HHmm, ISODate, ISODateTime, WeekStart, Weekday } from "@/lib/types";

const DAY_MS = 86_400_000;
const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;
const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local calendar date of `d` as "YYYY-MM-DD". */
export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Parses "YYYY-MM-DD" as local midnight (not UTC). */
export function parseISODate(s: ISODate): Date {
  const parts = s.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  return new Date(year, month - 1, day);
}

/** Local midnight of the day containing `d`. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Returns local midnight `days` calendar days after `d` (negative = before). */
export function addDays(d: Date, days: number): Date {
  const result = startOfDay(d);
  result.setDate(result.getDate() + days);
  return result;
}

/**
 * Whole calendar days from `a` to `b` (b - a), based on local calendar dates.
 * Uses UTC date serials so DST transitions can never skew the result.
 */
export function calendarDayDiff(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / DAY_MS);
}

/** Monday of the ISO week containing `d`, at local midnight. */
export function startOfISOWeek(d: Date): Date {
  return addDays(d, -(isoWeekday(d) - 1));
}

/** First day (local midnight) of the week containing `d` for the chosen week start. */
export function startOfWeek(d: Date, weekStartsOn: WeekStart = "monday"): Date {
  const offset = weekStartsOn === "sunday" ? d.getDay() : (d.getDay() + 6) % 7;
  return addDays(d, -offset);
}

/** 1 = Monday ... 7 = Sunday. */
export function isoWeekday(d: Date): Weekday {
  const day = d.getDay();
  return (day === 0 ? 7 : day) as Weekday;
}

function parseHHmm(time: HHmm): { hours: number; minutes: number } {
  const raw = time.trim();
  if (raw.includes(":")) {
    const [h, m] = raw.split(":");
    return { hours: Number(h ?? 0) || 0, minutes: Number(m ?? 0) || 0 };
  }
  if (/^\d{3,4}$/.test(raw)) {
    const padded = raw.padStart(4, "0");
    return { hours: Number(padded.slice(0, 2)), minutes: Number(padded.slice(2, 4)) };
  }
  return { hours: Number(raw) || 0, minutes: 0 };
}

function formatOffset(d: Date): string {
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  return `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

/**
 * Combines a local date and "HH:mm" time into an ISO datetime carrying the
 * local UTC offset, e.g. "2027-01-15T23:59:00+08:00".
 */
export function combineDateTime(date: ISODate, time: HHmm): ISODateTime {
  const base = parseISODate(date);
  const { hours, minutes } = parseHHmm(time);
  const dt = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    hours,
    minutes,
    0,
    0,
  );
  return `${toISODate(dt)}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:00${formatOffset(dt)}`;
}

/** Local datetime with the UTC offset, e.g. "2027-01-15T14:03:00+08:00". */
export function toLocalIsoDateTime(d: Date): ISODateTime {
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  return `${toISODate(d)}T${time}${formatOffset(d)}`;
}

/** Short date label, e.g. "15 Jan". */
export function formatShortDate(d: Date): string {
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

function pad2Time(hours: number, minutes: number): string {
  return `${pad2(hours)}:${pad2(minutes)}`;
}

/**
 * Short human label for a due datetime relative to `now`:
 * "Today 23:59", "Tomorrow 10:00", "Fri 23:59" (within 6 days),
 * "15 Jan 23:59" otherwise; past dues become "Yesterday" / "3d overdue".
 */
/**
 * Sentence-style due label for notification bodies:
 * "Due today at 23:59", "Due tomorrow at 10:00", "Due Fri at 23:59",
 * "Due 15 Jan at 23:59".
 */
export function formatDueNotification(due: ISODateTime, now: Date): string {
  const dueDate = new Date(due);
  const time = pad2Time(dueDate.getHours(), dueDate.getMinutes());
  const diff = calendarDayDiff(now, dueDate);

  if (diff < 0) {
    return diff === -1 ? "Due yesterday" : `Due ${-diff}d overdue`;
  }
  if (diff === 0) return `Due today at ${time}`;
  if (diff === 1) return `Due tomorrow at ${time}`;
  if (diff <= 6) return `Due ${WEEKDAYS_SHORT[dueDate.getDay()]} at ${time}`;
  return `Due ${formatShortDate(dueDate)} at ${time}`;
}

/** Date with weekday, e.g. "13 Jan, Wed". */
export function formatShortDateWithDay(d: Date): string {
  return `${formatShortDate(d)}, ${WEEKDAYS_SHORT[d.getDay()]}`;
}

export function formatDue(due: ISODateTime, now: Date): string {
  const dueDate = new Date(due);
  const time = pad2Time(dueDate.getHours(), dueDate.getMinutes());
  const diff = calendarDayDiff(now, dueDate);
  const dayDate = formatShortDateWithDay(dueDate);

  if (diff < 0) {
    if (diff === -1) return `Yesterday ${dayDate} ${time}`;
    return `${dayDate} ${time} · ${-diff}d overdue`;
  }
  if (diff === 0) return `Today ${dayDate} ${time}`;
  if (diff === 1) return `Tomorrow ${dayDate} ${time}`;
  return `${dayDate} ${time}`;
}

export type RelativeBucket =
  | "overdue"
  | "today"
  | "tomorrow"
  | "thisWeek"
  | "nextWeek"
  | "later"
  | "none";

/** Buckets a due datetime for grouping in lists. */
export function relativeBucket(due: ISODateTime | null, now: Date): RelativeBucket {
  if (!due) return "none";
  const dueDate = new Date(due);
  if (dueDate.getTime() < now.getTime()) return "overdue";

  const diff = calendarDayDiff(now, dueDate);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";

  const weekStart = startOfISOWeek(now);
  const offsetFromWeekStart = calendarDayDiff(weekStart, dueDate);
  if (offsetFromWeekStart >= 0 && offsetFromWeekStart <= 6) return "thisWeek";
  if (offsetFromWeekStart >= 7 && offsetFromWeekStart <= 13) return "nextWeek";
  return "later";
}
