// Resolves the model's DateRef into a concrete local due datetime using the
// semester's academic calendar and the request's `now`. Never throws.

import type { AiSemesterContext, DateRef } from "@/lib/ai/contract";
import { dateForTeachingWeekday, teachingWeekStart } from "@/lib/academic";
import {
  addDays,
  combineDateTime,
  isoWeekday,
  parseISODate,
  startOfDay,
  toISODate,
} from "@/lib/dates";
import type { ISODate, ISODateTime, Semester, Weekday } from "@/lib/types";

type ResolvedDate = { due: ISODateTime | null; allDay: boolean };

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function nullResult(): ResolvedDate {
  return { due: null, allDay: false };
}

/** Picks the semester facts the AI needs from a full Semester. */
export function toAiSemesterContext(sem: Semester): AiSemesterContext {
  return {
    name: sem.name,
    school: sem.school,
    startDate: sem.startDate,
    teachingWeeks: sem.teachingWeeks,
    recessAfterWeek: sem.recessAfterWeek,
    hasReadingWeek: sem.hasReadingWeek,
    examWeeks: sem.examWeeks,
  };
}

function toMinimalSemester(sem: AiSemesterContext): Semester {
  return {
    id: "",
    name: sem.name,
    school: sem.school,
    startDate: sem.startDate,
    teachingWeeks: sem.teachingWeeks,
    recessAfterWeek: sem.recessAfterWeek,
    hasReadingWeek: sem.hasReadingWeek,
    examWeeks: sem.examWeeks,
    createdAt: "",
  };
}

function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const parsed = parseISODate(value);
  return !Number.isNaN(parsed.getTime()) && toISODate(parsed) === value;
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** Valid "HH:mm" -> as given, allDay false; absent/invalid -> 23:59, allDay true. */
function resolveTime(time: unknown): { time: string; allDay: boolean } {
  if (typeof time === "string" && TIME_RE.test(time)) {
    return { time, allDay: false };
  }
  return { time: "23:59", allDay: true };
}

function withDate(date: Date, time: unknown): ResolvedDate {
  if (Number.isNaN(date.getTime())) return nullResult();
  const { time: hhmm, allDay } = resolveTime(time);
  return { due: combineDateTime(toISODate(date), hhmm), allDay };
}

/**
 * Turns a DateRef from the model into { due, allDay } relative to the semester
 * and `now`. Invalid, out-of-range or unknown refs resolve to { due: null,
 * allDay: false }.
 */
export function resolveDateRef(
  sem: AiSemesterContext | null,
  ref: DateRef,
  now: Date,
): { due: ISODateTime | null; allDay: boolean } {
  try {
    if (!ref || typeof ref !== "object") return nullResult();
    const input = ref as DateRef;

    switch (input.type) {
      case "absolute": {
        if (!isValidISODate(input.date)) return nullResult();
        const { time, allDay } = resolveTime(input.time);
        return { due: combineDateTime(input.date, time), allDay };
      }

      case "teachingWeek": {
        if (!sem || !isValidISODate(sem.startDate)) return nullResult();
        if (!isIntegerInRange(input.week, 1, sem.teachingWeeks)) return nullResult();
        if (!isIntegerInRange(input.day, 1, 7)) return nullResult();
        const date = dateForTeachingWeekday(
          toMinimalSemester(sem),
          input.week,
          input.day as Weekday,
        );
        return withDate(date, input.time);
      }

      case "special": {
        if (!sem || !isValidISODate(sem.startDate)) return nullResult();
        const minSem = toMinimalSemester(sem);
        let periodMonday: Date;
        let maxWeekOffset = 20;

        if (input.period === "recess") {
          if (!isIntegerInRange(sem.recessAfterWeek, 1, sem.teachingWeeks - 1)) {
            return nullResult();
          }
          periodMonday = addDays(teachingWeekStart(minSem, sem.recessAfterWeek), 7);
        } else if (input.period === "reading") {
          if (!sem.hasReadingWeek) return nullResult();
          periodMonday = addDays(teachingWeekStart(minSem, sem.teachingWeeks), 7);
        } else if (input.period === "exam") {
          periodMonday = addDays(
            teachingWeekStart(minSem, sem.teachingWeeks),
            7 + (sem.hasReadingWeek ? 7 : 0),
          );
          maxWeekOffset = sem.examWeeks - 1;
        } else {
          return nullResult();
        }

        const weekOffset = input.weekOffset === undefined ? 0 : input.weekOffset;
        if (!isIntegerInRange(weekOffset, 0, Math.min(20, maxWeekOffset))) {
          return nullResult();
        }
        const day = input.day === undefined ? 1 : input.day;
        if (!isIntegerInRange(day, 1, 7)) return nullResult();
        const date = addDays(periodMonday, weekOffset * 7 + (day - 1));
        return withDate(date, input.time);
      }

      case "weekday": {
        if (!isIntegerInRange(input.day, 1, 7)) return nullResult();
        if (!(now instanceof Date) || Number.isNaN(now.getTime())) return nullResult();
        let ahead = (input.day - isoWeekday(now) + 7) % 7;
        if (ahead === 0 && input.next === true) ahead = 7;
        return withDate(addDays(startOfDay(now), ahead), input.time);
      }

      case "relative": {
        if (!isIntegerInRange(input.days, -366, 366)) return nullResult();
        if (!(now instanceof Date) || Number.isNaN(now.getTime())) return nullResult();
        const date = addDays(startOfDay(now), input.days);
        return withDate(date, input.time);
      }

      case "unknown":
      default:
        return nullResult();
    }
  } catch {
    return nullResult();
  }
}
