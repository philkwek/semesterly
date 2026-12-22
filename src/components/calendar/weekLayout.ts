// Pure geometry for the week view's time grid.

import type { CalendarItem } from "@/lib/calendarItems";

export const START_HOUR = 8;
const END_HOUR = 22;
export const HOUR_HEIGHT = 56;
export const START_MIN = START_HOUR * 60;
export const END_MIN = END_HOUR * 60;
export const TOTAL_HEIGHT = (END_HOUR - START_HOUR) * HOUR_HEIGHT;
export const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, index) => START_HOUR + index);
const MIN_BLOCK_HEIGHT = 20;
export const MARKER_HEIGHT = 18;

export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function blockPosition(item: CalendarItem): { top: number; height: number } {
  const startRaw = minutesOfDay(item.start);
  const endRaw = item.end ? minutesOfDay(item.end) : startRaw + 30;
  const startMin = clamp(startRaw, START_MIN, END_MIN);
  const endMin = clamp(endRaw <= startRaw ? startRaw + 30 : endRaw, START_MIN, END_MIN);
  const rawTop = ((startMin - START_MIN) / 60) * HOUR_HEIGHT;
  const top = Math.min(rawTop, TOTAL_HEIGHT - MIN_BLOCK_HEIGHT);
  const rawHeight = ((Math.max(endMin, startMin) - startMin) / 60) * HOUR_HEIGHT;
  const height = clamp(rawHeight, MIN_BLOCK_HEIGHT, TOTAL_HEIGHT - top);
  return { top, height };
}

export function markerTop(item: CalendarItem): number {
  const due = minutesOfDay(item.start);
  const clamped = clamp(due, START_MIN, END_MIN);
  const top = ((clamped - START_MIN) / 60) * HOUR_HEIGHT;
  return clamp(top, 0, TOTAL_HEIGHT - MARKER_HEIGHT);
}

/** What assignLanes compares: the space a block is drawn in, not its real length. */
export function blockInterval(item: CalendarItem): { startMs: number; endMs: number } {
  const { top, height } = blockPosition(item);
  // Rounded so float noise cannot make back-to-back classes overlap.
  return { startMs: Math.round(top), endMs: Math.round(top + height) };
}

/** Groups markers (sorted by time) whose pills would be drawn over each other. */
export function clusterMarkers(markers: CalendarItem[]): CalendarItem[][] {
  const clusters: CalendarItem[][] = [];
  for (const marker of markers) {
    const last = clusters[clusters.length - 1];
    if (last && markerTop(marker) < markerTop(last[0]) + MARKER_HEIGHT) last.push(marker);
    else clusters.push([marker]);
  }
  return clusters;
}
