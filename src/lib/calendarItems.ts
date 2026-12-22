// Pure helpers that turn tasks and weekly class slots into calendar items.

import { format } from "date-fns";
import { dateForTeachingWeekday, type AcademicWeek } from "@/lib/academic";
import { addDays, isoWeekday, startOfDay, startOfWeek, toISODate } from "@/lib/dates";
import type { ClassSlot, ISODate, Semester, Task, WeekStart } from "@/lib/types";

/** Number of days shown in the agenda view from the selected date. */
export const AGENDA_RANGE_DAYS = 30;

export interface CalendarItem {
  id: string;
  kind: "task" | "class";
  title: string;
  start: Date;
  end: Date | null;
  allDay: boolean;
  moduleId: string | null;
  task?: Task;
  slot?: ClassSlot;
  done: boolean;
}

export interface BuildCalendarItemsArgs {
  tasks: Task[];
  slots: ClassSlot[];
  semester: Semester | null;
  from: Date;
  /** Inclusive last calendar day of the range. */
  to: Date;
}

function parseHHmm(value: string): { hours: number; minutes: number } {
  const raw = value.trim();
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

/** Local datetime on `day`'s calendar date at the given "HH:mm" time. */
function atTime(day: Date, time: string): Date {
  const { hours, minutes } = parseHHmm(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes, 0, 0);
}

function asValidDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Builds the calendar items that fall inside the inclusive calendar-day range
 * `[from, to]`:
 * - tasks with a due date whose start day (due day without `task.start`) is in range
 * - class slots expanded into one item per teaching week whose date is in range
 *
 * Items are sorted by start time (ties broken by id, so classes precede tasks).
 */
export function buildCalendarItems({
  tasks,
  slots,
  semester,
  from,
  to,
}: BuildCalendarItemsArgs): CalendarItem[] {
  const fromDay = startOfDay(from);
  const toDay = startOfDay(to);
  if (toDay.getTime() < fromDay.getTime()) return [];

  const items: CalendarItem[] = [];

  for (const task of tasks) {
    const due = asValidDate(task.due);
    if (!due) continue;
    const taskStart = asValidDate(task.start);
    const start = taskStart ?? due;
    const startDay = startOfDay(start);
    if (startDay.getTime() < fromDay.getTime() || startDay.getTime() > toDay.getTime()) continue;

    items.push({
      id: `task:${task.id}`,
      kind: "task",
      title: task.title,
      start,
      end: taskStart ? due : null,
      allDay: task.allDay,
      moduleId: task.moduleId,
      task,
      done: task.status === "done",
    });
  }

  if (semester) {
    const lastTeachingWeek = Math.floor(semester.teachingWeeks);
    for (const slot of slots) {
      const weeks = Array.from(new Set(slot.weeks)).sort((a, b) => a - b);
      for (const week of weeks) {
        if (!Number.isInteger(week) || week < 1 || week > lastTeachingWeek) continue;
        const date = dateForTeachingWeekday(semester, week, slot.day);
        if (date.getTime() < fromDay.getTime() || date.getTime() > toDay.getTime()) continue;

        items.push({
          id: `class:${slot.id}:w${week}`,
          kind: "class",
          title: `${slot.lessonType} · ${slot.venue}`,
          start: atTime(date, slot.start),
          end: atTime(date, slot.end),
          allDay: false,
          moduleId: slot.moduleId,
          slot,
          done: false,
        });
      }
    }
  }

  items.sort((a, b) => {
    const diff = a.start.getTime() - b.start.getTime();
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });

  return items;
}

/** Groups items by the local calendar day of their start (`YYYY-MM-DD`). */
export function itemsByDay(items: CalendarItem[]): Map<ISODate, CalendarItem[]> {
  const map = new Map<ISODate, CalendarItem[]>();
  for (const item of items) {
    const key = toISODate(item.start);
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return map;
}

/** Compact academic-week code used in the month grid's left column. */
export function academicWeekCode(week: AcademicWeek): string {
  switch (week.kind) {
    case "teaching":
      return `W${week.week}`;
    case "recess":
      return "R";
    case "reading":
      return "RW";
    case "exam":
      return `E${week.week}`;
    case "before":
    case "after":
      return "";
  }
}

// ---------------- Week grid view helpers ----------------

/** Moves one visible day forward/back, skipping weekends when they are hidden. */
export function stepDay(date: Date, direction: 1 | -1, showWeekends: boolean): Date {
  let cursor = addDays(date, direction);
  let guard = 0;
  while (!showWeekends && isoWeekday(cursor) > 5 && guard < 7) {
    cursor = addDays(cursor, direction);
    guard += 1;
  }
  return cursor;
}

/** Snaps a weekend date forward to the next visible weekday when weekends are hidden. */
export function snapToVisibleDay(date: Date, showWeekends: boolean): Date {
  let cursor = startOfDay(date);
  let guard = 0;
  while (!showWeekends && isoWeekday(cursor) > 5 && guard < 7) {
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return cursor;
}

/**
 * Days shown in the week grid.
 * - Desktop: the full week starting on `weekStartsOn` (Mon–Fri when weekends are hidden).
 * - Mobile (compact): three consecutive days starting at the anchor
 *   (weekends skipped when hidden).
 */
export function visibleWeekDays(
  anchor: Date,
  compact: boolean,
  showWeekends: boolean,
  weekStartsOn: WeekStart = "monday",
): Date[] {
  if (!compact) {
    const start = startOfWeek(anchor, weekStartsOn);
    const week = Array.from({ length: 7 }, (_, index) => addDays(start, index));
    return showWeekends ? week : week.filter((day) => isoWeekday(day) <= 5);
  }

  const first = snapToVisibleDay(anchor, showWeekends);
  const days: Date[] = [first];
  while (days.length < 3) {
    days.push(stepDay(days[days.length - 1], 1, showWeekends));
  }
  return days;
}

/**
 * Human range heading with an en dash:
 * "11 – 17 Jan 2027", "26 Jan – 1 Feb 2027", "29 Dec 2026 – 4 Jan 2027".
 */
export function formatRangeHeading(start: Date, end: Date): string {
  if (start.getTime() === end.getTime()) return format(start, "d MMM yyyy");
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  if (sameMonth) return `${format(start, "d")} – ${format(end, "d MMM yyyy")}`;
  if (sameYear) return `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`;
  return `${format(start, "d MMM yyyy")} – ${format(end, "d MMM yyyy")}`;
}

export interface Lane {
  lane: number;
  lanes: number;
}

/**
 * Greedy overlap layout for time blocks sorted by start time.
 * Blocks in the same overlapping cluster share the cluster's lane count.
 */
export function assignLanes(intervals: Array<{ startMs: number; endMs: number }>): Lane[] {
  const result: Lane[] = intervals.map(() => ({ lane: 0, lanes: 1 }));
  if (intervals.length === 0) return result;

  let clusterStart = 0;
  let clusterEnd = Number.NEGATIVE_INFINITY;

  const flush = (endIndex: number) => {
    if (endIndex <= clusterStart) return;
    const laneEnds: number[] = [];
    for (let i = clusterStart; i < endIndex; i += 1) {
      const interval = intervals[i];
      let lane = laneEnds.findIndex((end) => end <= interval.startMs);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(interval.endMs);
      } else {
        laneEnds[lane] = interval.endMs;
      }
      result[i].lane = lane;
    }
    const lanes = laneEnds.length;
    for (let i = clusterStart; i < endIndex; i += 1) result[i].lanes = lanes;
  };

  for (let i = 0; i < intervals.length; i += 1) {
    const interval = intervals[i];
    if (i > clusterStart && interval.startMs >= clusterEnd) {
      flush(i);
      clusterStart = i;
      clusterEnd = Number.NEGATIVE_INFINITY;
    }
    if (interval.endMs > clusterEnd) clusterEnd = interval.endMs;
  }
  flush(intervals.length);

  return result;
}
