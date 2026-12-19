// Pure layout helpers for the read-only NUSMods-style Timetable view.

import { formatWeeks, normalizeSortedWeeks } from "@/components/automations/format";
import { assignLanes } from "@/lib/calendarItems";
import type { ClassSlot, Weekday } from "@/lib/types";

export const DEFAULT_START_HOUR = 8;
export const DEFAULT_END_HOUR = 18;

export interface HourRange {
  startHour: number;
  endHour: number;
}

export interface LaidOutSlot {
  slot: ClassSlot;
  startMin: number;
  endMin: number;
  lane: number;
  lanes: number;
}

/** Parses "HH:mm" or "HHmm" into minutes since midnight. */
export function parseTimeToMinutes(value: string): number {
  const raw = value.trim();
  if (raw.includes(":")) {
    const [h, m] = raw.split(":");
    return (Number(h ?? 0) || 0) * 60 + (Number(m ?? 0) || 0);
  }
  if (/^\d{3,4}$/.test(raw)) {
    const padded = raw.padStart(4, "0");
    return Number(padded.slice(0, 2)) * 60 + Number(padded.slice(2, 4));
  }
  return (Number(raw) || 0) * 60;
}

/**
 * Computes the visible hour bounds for the timetable grid.
 * Defaults to 08:00–18:00 and expands to fit earlier/later classes.
 */
export function computeHourRange(slots: ClassSlot[]): HourRange {
  let startHour = DEFAULT_START_HOUR;
  let endHour = DEFAULT_END_HOUR;

  for (const slot of slots) {
    const startMin = parseTimeToMinutes(slot.start);
    const endMin = parseTimeToMinutes(slot.end);
    const slotStartHour = Math.max(0, Math.floor(startMin / 60));
    const slotEndHour = Math.min(24, Math.ceil((endMin > startMin ? endMin : startMin + 30) / 60));
    if (slotStartHour < startHour) startHour = slotStartHour;
    if (slotEndHour > endHour) endHour = slotEndHour;
  }

  if (endHour <= startHour) {
    endHour = Math.min(24, startHour + 1);
  }

  return { startHour, endHour };
}

/** Always includes Mon–Fri; appends Sat/Sun only if a slot falls on them. */
export function computeTimetableDays(slots: ClassSlot[]): Weekday[] {
  const days: Weekday[] = [1, 2, 3, 4, 5];
  if (slots.some((slot) => slot.day === 6)) days.push(6);
  if (slots.some((slot) => slot.day === 7)) days.push(7);
  return days;
}

function sameNumbers(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Compact week badge for a class slot:
 * - null if the slot runs every teaching week 1..teachingWeeks
 * - "Odd wks" / "Even wks" when matching all odd or even teaching weeks
 * - "Wks ..." / "Wk ..." otherwise
 */
export function formatCompactWeeks(weeks: number[], teachingWeeks: number): string | null {
  const last = Math.max(1, Math.floor(teachingWeeks));
  const normalized = normalizeSortedWeeks(weeks).filter((w) => w <= last);
  if (normalized.length === 0) return null;

  const all: number[] = [];
  const odds: number[] = [];
  const evens: number[] = [];
  for (let w = 1; w <= last; w += 1) {
    all.push(w);
    if (w % 2 === 1) odds.push(w);
    else evens.push(w);
  }

  if (sameNumbers(normalized, all)) return null;
  if (odds.length > 0 && sameNumbers(normalized, odds)) return "Odd wks";
  if (evens.length > 0 && sameNumbers(normalized, evens)) return "Even wks";

  return formatWeeks(normalized).replace(/^Weeks /, "Wks ").replace(/^Week /, "Wk ");
}

/**
 * Sorts a single day's slots and assigns overlap lanes so concurrent classes
 * (such as odd/even week slots at the same time) render cleanly without colliding.
 */
export function layoutDaySlots(slots: ClassSlot[]): LaidOutSlot[] {
  const prepared = slots
    .map((slot) => {
      const startMin = parseTimeToMinutes(slot.start);
      const rawEnd = parseTimeToMinutes(slot.end);
      const endMin = rawEnd > startMin ? rawEnd : startMin + 30;
      return { slot, startMin, endMin };
    })
    .sort((a, b) => {
      if (a.startMin !== b.startMin) return a.startMin - b.startMin;
      if (a.endMin !== b.endMin) return a.endMin - b.endMin;
      return a.slot.id.localeCompare(b.slot.id);
    });

  const lanes = assignLanes(
    prepared.map((item) => ({ startMs: item.startMin, endMs: item.endMin })),
  );

  return prepared.map((item, index) => ({
    ...item,
    lane: lanes[index]?.lane ?? 0,
    lanes: lanes[index]?.lanes ?? 1,
  }));
}
