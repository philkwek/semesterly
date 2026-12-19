// Persists the user's Schedule view choices on this device (localStorage).

import type { ISODate } from "@/lib/types";

export const SCHEDULE_VIEW_STORAGE_KEY = "semesterly:schedule-view";
const LEGACY_CALENDAR_VIEW_STORAGE_KEY = "semesterly:calendar-view";

export type ScheduleViewMode = "month" | "week" | "timetable" | "agenda";
export type TimetableOrientation = "horizontal" | "vertical";

export interface ScheduleViewPrefs {
  view: ScheduleViewMode;
  showClasses: boolean;
  /** Local calendar date "YYYY-MM-DD" currently in view. */
  date: ISODate;
  timetableOrientation: TimetableOrientation;
}

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

const VALID_VIEWS: readonly ScheduleViewMode[] = ["month", "week", "timetable", "agenda"];
const VALID_ORIENTATIONS: readonly TimetableOrientation[] = ["horizontal", "vertical"];

function isScheduleViewMode(value: unknown): value is ScheduleViewMode {
  return typeof value === "string" && (VALID_VIEWS as readonly string[]).includes(value);
}

function isTimetableOrientation(value: unknown): value is TimetableOrientation {
  return typeof value === "string" && (VALID_ORIENTATIONS as readonly string[]).includes(value);
}

function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

function getDefaultStorage(): Storage | undefined {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    return storage ?? undefined;
  } catch {
    // Accessing localStorage can throw (e.g. blocked storage in some browsers).
    return undefined;
  }
}

export function loadScheduleViewPrefs(storage?: ReadStorage): Partial<ScheduleViewPrefs> | null {
  const store = storage ?? getDefaultStorage();
  if (!store) return null;

  try {
    // Fall back to the legacy key so saved choices survive the rename.
    const raw =
      store.getItem(SCHEDULE_VIEW_STORAGE_KEY) ?? store.getItem(LEGACY_CALENDAR_VIEW_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;

    const record = parsed as Record<string, unknown>;
    const prefs: Partial<ScheduleViewPrefs> = {};

    if (isScheduleViewMode(record.view)) prefs.view = record.view;
    if (typeof record.showClasses === "boolean") prefs.showClasses = record.showClasses;
    if (isValidISODate(record.date)) prefs.date = record.date;
    if (isTimetableOrientation(record.timetableOrientation)) {
      prefs.timetableOrientation = record.timetableOrientation;
    }

    return Object.keys(prefs).length > 0 ? prefs : null;
  } catch {
    return null;
  }
}

export function saveScheduleViewPrefs(prefs: ScheduleViewPrefs, storage?: WriteStorage): void {
  const store = storage ?? getDefaultStorage();
  if (!store) return;

  const next: ScheduleViewPrefs = {
    view: prefs.view,
    showClasses: prefs.showClasses,
    date: prefs.date,
    timetableOrientation: prefs.timetableOrientation,
  };

  try {
    store.setItem(SCHEDULE_VIEW_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // localStorage may be unavailable (private mode, quota); preferences are best effort.
  }
}
