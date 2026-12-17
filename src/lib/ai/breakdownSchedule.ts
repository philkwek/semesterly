// Scheduling for task breakdown steps: turns step effort shares into calendar
// dates in code, nudging off heavy class days, and formats subtask titles.
// Pure functions; dates use the runtime's local timezone (Singapore).

import { getAcademicWeek } from "@/lib/academic";
import type { BreakdownStep } from "@/lib/ai/contract";
import {
  addDays,
  calendarDayDiff,
  isoWeekday,
  startOfDay,
  toISODate,
} from "@/lib/dates";
import type { ClassSlot, ISODate, ISODateTime, Semester, Subtask } from "@/lib/types";

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

export interface ScheduledStep {
  title: string;
  byDate: ISODate;
  /** e.g. "Wed 11 Feb". */
  label: string;
  /** `${title} · by ${label}`. */
  subtaskTitle: string;
}

function timeToMinutes(time: string): number {
  const raw = time.trim();
  if (raw.includes(":")) {
    const [h, m] = raw.split(":");
    return (Number(h) || 0) * 60 + (Number(m) || 0);
  }
  if (/^\d{3,4}$/.test(raw)) {
    const padded = raw.padStart(4, "0");
    return Number(padded.slice(0, 2)) * 60 + Number(padded.slice(2, 4));
  }
  return (Number(raw) || 0) * 60;
}

/** Total class hours on `date` across slots of the same semester in that teaching week. */
function classHours(date: Date, semester: Semester | null, slots: ClassSlot[]): number {
  if (!semester) return 0;
  const week = getAcademicWeek(semester, date);
  if (week.kind !== "teaching") return 0;
  const weekday = isoWeekday(date);
  let minutes = 0;
  for (const slot of slots) {
    if (slot.semesterId !== semester.id) continue;
    if (slot.day !== weekday) continue;
    if (!slot.weeks.includes(week.week)) continue;
    minutes += Math.max(0, timeToMinutes(slot.end) - timeToMinutes(slot.start));
  }
  return minutes / 60;
}

/** Deterministic en-GB style label, e.g. "Wed 11 Feb". */
function formatStepLabel(date: Date): string {
  return `${WEEKDAYS_SHORT[date.getDay()]} ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

/**
 * Distributes steps between today and the due day by effort share. The last
 * step lands on the due day; steps landing on a day with >= 4 class hours are
 * moved one day earlier when the previous day is free enough.
 */
export function scheduleBreakdown(
  steps: BreakdownStep[],
  ctx: { due: ISODateTime; now: Date; semester: Semester | null; slots: ClassSlot[] },
): ScheduledStep[] {
  if (steps.length === 0) return [];

  const today = startOfDay(ctx.now);
  const dueDay = startOfDay(new Date(ctx.due));
  const dates: Date[] = [];

  if (dueDay.getTime() <= today.getTime()) {
    for (let i = 0; i < steps.length; i++) dates.push(dueDay);
  } else {
    const span = calendarDayDiff(today, dueDay);
    const weights = steps.map((step) =>
      Number.isFinite(step.effortShare) && step.effortShare > 0 ? step.effortShare : 1,
    );
    const total = weights.reduce((sum, w) => sum + w, 0);
    let cumulative = 0;
    let previous = today;

    for (let i = 0; i < steps.length; i++) {
      let target: Date;
      if (i === steps.length - 1) {
        target = dueDay;
      } else {
        cumulative += weights[i];
        const fraction = total > 0 ? cumulative / total : (i + 1) / steps.length;
        target = addDays(today, Math.round(fraction * span));
      }
      if (target.getTime() < today.getTime()) target = today;
      if (target.getTime() > dueDay.getTime()) target = dueDay;
      if (target.getTime() < previous.getTime()) target = previous;

      if (i < steps.length - 1) {
        const hours = classHours(target, ctx.semester, ctx.slots);
        if (hours >= 4) {
          const previousDay = addDays(target, -1);
          const previousHours = classHours(previousDay, ctx.semester, ctx.slots);
          if (
            previousDay.getTime() >= previous.getTime() &&
            previousHours < hours
          ) {
            target = previousDay;
          }
        }
      }

      dates.push(target);
      previous = target;
    }
  }

  return steps.map((step, i) => {
    const date = dates[i];
    const label = formatStepLabel(date);
    return {
      title: step.title,
      byDate: toISODate(date),
      label,
      subtaskTitle: `${step.title} · by ${label}`,
    };
  });
}

/** Converts scheduled steps into unfinished task subtasks. */
export function toSubtasks(scheduled: ScheduledStep[], makeId: () => string): Subtask[] {
  return scheduled.map((step) => ({
    id: makeId(),
    title: step.subtaskTitle,
    done: false,
  }));
}
