// Academic calendar logic: teaching weeks, recess, reading and exam weeks.

import type { ISODate, School, Semester, Weekday } from "@/lib/types";
import { addDays, calendarDayDiff, parseISODate, toISODate } from "@/lib/dates";

export type AcademicWeek =
  | { kind: "teaching"; week: number }
  | { kind: "recess" }
  | { kind: "reading" }
  | { kind: "exam"; week: number }
  | { kind: "before" }
  | { kind: "after" };

export interface SchoolPreset {
  teachingWeeks: number;
  recessAfterWeek: number;
  hasReadingWeek: boolean;
  examWeeks: number;
}

export const SCHOOL_PRESETS: Record<School, SchoolPreset> = {
  NUS: { teachingWeeks: 13, recessAfterWeek: 6, hasReadingWeek: true, examWeeks: 2 },
  NTU: { teachingWeeks: 13, recessAfterWeek: 7, hasReadingWeek: true, examWeeks: 2 },
  SMU: { teachingWeeks: 13, recessAfterWeek: 7, hasReadingWeek: true, examWeeks: 2 },
  Other: { teachingWeeks: 13, recessAfterWeek: 6, hasReadingWeek: true, examWeeks: 2 },
};

/** A recess week is only inserted when it falls strictly between teaching weeks. */
function hasRecessWeek(sem: Semester): boolean {
  return sem.recessAfterWeek > 0 && sem.recessAfterWeek < sem.teachingWeeks;
}

/** Weeks from the start of the semester until the end of the exam period. */
function totalSemesterWeeks(sem: Semester): number {
  return (
    sem.teachingWeeks +
    (hasRecessWeek(sem) ? 1 : 0) +
    (sem.hasReadingWeek ? 1 : 0) +
    sem.examWeeks
  );
}

export function getAcademicWeek(sem: Semester, date: Date): AcademicWeek {
  const start = parseISODate(sem.startDate);
  const dayIndex = calendarDayDiff(start, date);
  if (dayIndex < 0) return { kind: "before" };

  const weekIndex = Math.floor(dayIndex / 7);
  const recess = hasRecessWeek(sem);

  if (recess) {
    const recessIndex = sem.recessAfterWeek; // 0-based week index of recess week
    if (weekIndex < recessIndex) return { kind: "teaching", week: weekIndex + 1 };
    if (weekIndex === recessIndex) return { kind: "recess" };
    if (weekIndex <= sem.teachingWeeks) return { kind: "teaching", week: weekIndex };
  } else if (weekIndex < sem.teachingWeeks) {
    return { kind: "teaching", week: weekIndex + 1 };
  }

  const postTeachingStart = sem.teachingWeeks + (recess ? 1 : 0);
  if (sem.hasReadingWeek && weekIndex === postTeachingStart) {
    return { kind: "reading" };
  }

  const examStart = postTeachingStart + (sem.hasReadingWeek ? 1 : 0);
  if (weekIndex < examStart + sem.examWeeks) {
    return { kind: "exam", week: weekIndex - examStart + 1 };
  }
  return { kind: "after" };
}

export function weekLabel(w: AcademicWeek): string {
  switch (w.kind) {
    case "teaching":
      return `Week ${w.week}`;
    case "recess":
      return "Recess Week";
    case "reading":
      return "Reading Week";
    case "exam":
      return `Exam Week ${w.week}`;
    case "before":
      return "Before semester";
    case "after":
      return "Semester ended";
  }
}

/** Monday of teaching week `week` (1-based), accounting for recess week. */
export function teachingWeekStart(sem: Semester, week: number): Date {
  const start = parseISODate(sem.startDate);
  const shift = hasRecessWeek(sem) && week > sem.recessAfterWeek ? 1 : 0;
  return addDays(start, (week - 1 + shift) * 7);
}

/** Calendar date of a weekday (1 = Mon .. 7 = Sun) in a teaching week. */
export function dateForTeachingWeekday(sem: Semester, week: number, day: Weekday): Date {
  return addDays(teachingWeekStart(sem, week), day - 1);
}

/** Sunday at the end of the exam period. */
export function semesterEnd(sem: Semester): Date {
  return addDays(parseISODate(sem.startDate), totalSemesterWeeks(sem) * 7 - 1);
}

export interface GuessedNusSemester {
  name: string;
  acadYear: string;
  semesterNo: 1 | 2;
  startDate: ISODate;
}

function nthMondayOfMonth(year: number, monthIndex: number, n: number): Date {
  const first = new Date(year, monthIndex, 1);
  const delta = (1 - first.getDay() + 7) % 7; // days until first Monday
  return new Date(year, monthIndex, 1 + delta + 7 * (n - 1));
}

function formatAcadYear(startYear: number): string {
  return `${startYear}-${startYear + 1}`;
}

function formatAyName(startYear: number): string {
  const a = String(startYear % 100).padStart(2, "0");
  const b = String((startYear + 1) % 100).padStart(2, "0");
  return `AY${a}/${b}`;
}

/**
 * Heuristic guess of the current NUS semester.
 * - June..Nov: Sem 1 of the AY starting this year (2nd Monday of August).
 * - Dec..May: Sem 2 of the AY starting the previous year (2nd Monday of January).
 */
export function guessNusSemester(today: Date): GuessedNusSemester {
  const year = today.getFullYear();
  const month = today.getMonth(); // 0-based

  if (month >= 5 && month <= 10) {
    const start = nthMondayOfMonth(year, 7, 2); // second Monday of August
    return {
      name: `${formatAyName(year)} Sem 1`,
      acadYear: formatAcadYear(year),
      semesterNo: 1,
      startDate: toISODate(start),
    };
  }

  const ayStartYear = month === 11 ? year : year - 1;
  const start = nthMondayOfMonth(ayStartYear + 1, 0, 2); // second Monday of January
  return {
    name: `${formatAyName(ayStartYear)} Sem 2`,
    acadYear: formatAcadYear(ayStartYear),
    semesterNo: 2,
    startDate: toISODate(start),
  };
}

export interface WeekOption {
  value: number;
  label: string;
}

/** Select options for teaching weeks 1..teachingWeeks. */
export function weekOptions(sem: Semester): WeekOption[] {
  const count = Math.max(0, Math.floor(sem.teachingWeeks));
  return Array.from({ length: count }, (_, i) => ({
    value: i + 1,
    label: `Week ${i + 1}`,
  }));
}
