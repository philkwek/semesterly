"use client";

import { useMemo } from "react";
import Link from "next/link";
import clsx from "clsx";
import { CalendarClock, Download, Layers } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { WEEKDAY_SHORT, formatWeeks } from "@/components/automations/format";
import type { OpenClass } from "./ClassDetailsSheet";
import { useSemester } from "@/hooks/useSemester";
import { moduleColor } from "@/lib/colors";
import { isoWeekday } from "@/lib/dates";
import {
  computeHourRange,
  computeTimetableDays,
  formatCompactWeeks,
  layoutDaySlots,
  type LaidOutSlot,
} from "@/lib/timetableLayout";
import type { ClassSlot, Module, Weekday } from "@/lib/types";

const TRACKS_PER_HOUR = 12; // 5-minute grid tracks for horizontal lanes
const HORIZONTAL_HOUR_MIN_WIDTH = 120;
const VERTICAL_HOUR_HEIGHT = 76;
const MIN_VERTICAL_BLOCK_HEIGHT = 64;
const VERTICAL_LANE_MIN_WIDTH = 132;

export interface TimetableViewProps {
  orientation: "horizontal" | "vertical";
  /** When a teaching week number is passed, filter slots to those active in that week; null = all weeks. */
  activeWeekOnly: number | null;
  onOpenClass: OpenClass;
}

function slotTooltip(slot: ClassSlot, mod: Module | null): string {
  const parts = [
    mod ? mod.code : null,
    slot.classNo ? `${slot.lessonType} [${slot.classNo}]` : slot.lessonType,
    `${slot.start}–${slot.end}`,
    slot.venue || null,
    formatWeeks(slot.weeks),
  ];
  return parts.filter(Boolean).join(" · ");
}

function lessonLabel(slot: ClassSlot): string {
  return slot.classNo ? `${slot.lessonType} [${slot.classNo}]` : slot.lessonType;
}

function HorizontalTimetable({
  days,
  hours,
  startHour,
  slotsByDay,
  todayWeekday,
  teachingWeeks,
  moduleById,
  onOpenClass,
}: {
  days: Weekday[];
  hours: number[];
  startHour: number;
  slotsByDay: Map<Weekday, LaidOutSlot[]>;
  todayWeekday: Weekday;
  teachingWeeks: number;
  moduleById: (id: string | null) => Module | null;
  onOpenClass: OpenClass;
}) {
  const startMin = startHour * 60;
  const totalTracks = hours.length * TRACKS_PER_HOUR;
  const minWidth = Math.max(680, hours.length * HORIZONTAL_HOUR_MIN_WIDTH + 56);

  return (
    <div className="surface-card overflow-hidden">
      <div className="max-h-[70dvh] overflow-auto sm:max-h-[calc(100dvh-15rem)]">
        <div style={{ minWidth }}>
          {/* Sticky hour header */}
          <div className="material sticky top-0 z-30 flex border-b-[0.5px] border-hairline">
            <div
              className="sticky left-0 z-40 w-14 shrink-0 border-r-[0.5px] border-hairline bg-surface"
              aria-hidden="true"
            />
            <div
              className="grid flex-1"
              style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}
            >
              {hours.map((hour) => (
                <div
                  key={hour}
                  className="num border-l-[0.5px] border-hairline px-2 py-2 text-[11px] leading-none text-text-faint first:border-l-0"
                >
                  {String(hour).padStart(2, "0")}:00
                </div>
              ))}
            </div>
          </div>

          {/* Day rows */}
          <div className="divide-y-[0.5px] divide-hairline">
            {days.map((day) => {
              const laidOut = slotsByDay.get(day) ?? [];
              const maxLanes = laidOut.reduce((max, item) => Math.max(max, item.lanes), 1);
              const laneRows: LaidOutSlot[][] = Array.from({ length: maxLanes }, () => []);
              for (const item of laidOut) {
                const index = Math.min(Math.max(item.lane, 0), maxLanes - 1);
                laneRows[index].push(item);
              }
              const isToday = day === todayWeekday;

              return (
                <div key={day} className="flex">
                  <div
                    className={clsx(
                      "sticky left-0 z-[25] flex w-14 shrink-0 items-center justify-center border-r-[0.5px] border-hairline bg-surface px-2",
                      isToday ? "text-accent" : "text-text-muted",
                    )}
                  >
                    {isToday && (
                      <span
                        className="pointer-events-none absolute inset-0 bg-accent-soft/60"
                        aria-hidden="true"
                      />
                    )}
                    <span className="label-mono relative text-[11px]">{WEEKDAY_SHORT[day]}</span>
                  </div>

                  <div className={clsx("relative flex-1", isToday && "bg-accent-soft/15")}>
                    {/* Hour gridlines */}
                    <div
                      className="pointer-events-none absolute inset-0 grid"
                      style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}
                      aria-hidden="true"
                    >
                      {hours.map((hour) => (
                        <div key={hour} className="border-l-[0.5px] border-hairline first:border-l-0" />
                      ))}
                    </div>

                    {/* Class lanes in normal grid flow so wrapped text expands the row */}
                    <div className="relative z-[5] flex flex-col">
                      {laneRows.map((laneItems, laneIndex) => (
                        <div
                          key={laneIndex}
                          className="grid min-h-[84px] py-1"
                          style={{
                            gridTemplateColumns: `repeat(${totalTracks}, minmax(0, 1fr))`,
                          }}
                        >
                          {laneItems.map((item) => {
                            const { slot } = item;
                            const mod = moduleById(slot.moduleId);
                            const c = mod ? moduleColor(mod.color) : null;
                            const startTrack = Math.max(
                              1,
                              Math.min(
                                totalTracks,
                                Math.floor((item.startMin - startMin) / 5) + 1,
                              ),
                            );
                            const endTrack = Math.max(
                              startTrack + 1,
                              Math.min(
                                totalTracks + 1,
                                Math.ceil((item.endMin - startMin) / 5) + 1,
                              ),
                            );
                            const weekTag = formatCompactWeeks(slot.weeks, teachingWeeks);

                            return (
                              <button
                                key={slot.id}
                                type="button"
                                onClick={() => onOpenClass(slot, null)}
                                title={slotTooltip(slot, mod)}
                                style={{
                                  gridColumn: `${startTrack} / ${endTrack}`,
                                  gridRow: 1,
                                }}
                                className={clsx(
                                  "pressable mx-0.5 flex min-w-0 flex-col justify-start rounded-[10px] border px-2 py-1.5 text-left transition-shadow hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                                  c
                                    ? clsx(c.soft, c.border, c.text)
                                    : "border-hairline bg-surface-2 text-text",
                                )}
                              >
                                <div className="flex min-w-0 items-center gap-1">
                                  <span
                                    className={clsx(
                                      "h-1.5 w-1.5 shrink-0 rounded-full",
                                      c ? c.dot : "bg-text-muted",
                                    )}
                                    aria-hidden="true"
                                  />
                                  <span className="break-words font-mono text-[12px] font-semibold leading-tight">
                                    {mod ? mod.code : "Module"}
                                  </span>
                                </div>
                                <p className="mt-0.5 break-words text-[12px] font-medium leading-tight">
                                  {lessonLabel(slot)}
                                </p>
                                <p className="num mt-0.5 break-words text-[11px] leading-tight opacity-80">
                                  {slot.venue || `${slot.start}–${slot.end}`}
                                </p>
                                {weekTag && (
                                  <p className="num mt-0.5 break-words text-[10px] font-medium leading-tight opacity-75">
                                    {weekTag}
                                  </p>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function VerticalTimetable({
  days,
  hours,
  startHour,
  endHour,
  slotsByDay,
  todayWeekday,
  teachingWeeks,
  moduleById,
  onOpenClass,
}: {
  days: Weekday[];
  hours: number[];
  startHour: number;
  endHour: number;
  slotsByDay: Map<Weekday, LaidOutSlot[]>;
  todayWeekday: Weekday;
  teachingWeeks: number;
  moduleById: (id: string | null) => Module | null;
  onOpenClass: OpenClass;
}) {
  const startMin = startHour * 60;
  const totalHeight = (endHour - startHour) * VERTICAL_HOUR_HEIGHT;
  const dayColumnTracks = days.map((day) => {
    const laidOut = slotsByDay.get(day) ?? [];
    const maxLanes = laidOut.reduce((max, item) => Math.max(max, item.lanes), 1);
    return `minmax(${maxLanes * VERTICAL_LANE_MIN_WIDTH}px, ${maxLanes}fr)`;
  });
  const columns = `3rem ${dayColumnTracks.join(" ")}`;

  return (
    <div className="surface-card overflow-hidden">
      <div className="max-h-[70dvh] min-h-[24rem] overflow-auto sm:max-h-[calc(100dvh-15rem)]">
        <div className="min-w-fit">
          {/* Sticky day header */}
          <div className="material sticky top-0 z-30 border-b-[0.5px] border-hairline">
            <div className="grid" style={{ gridTemplateColumns: columns }}>
              <div
                className="sticky left-0 z-40 border-r-[0.5px] border-hairline bg-surface"
                aria-hidden="true"
              />
              {days.map((day, index) => {
                const isToday = day === todayWeekday;
                return (
                  <div
                    key={day}
                    className={clsx(
                      "flex items-center justify-center px-1 py-2.5",
                      index > 0 && "border-l-[0.5px] border-hairline",
                      isToday && "bg-accent-soft/60",
                    )}
                  >
                    <span className={clsx("label-mono", isToday && "text-accent")}>
                      {WEEKDAY_SHORT[day]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Time grid */}
          <div className="grid pt-2" style={{ gridTemplateColumns: columns }}>
            <div
              className="sticky left-0 z-[25] border-r-[0.5px] border-hairline bg-surface"
              style={{ height: totalHeight }}
              aria-hidden="true"
            >
              {hours.map((hour) => (
                <span
                  key={hour}
                  className="num absolute right-1.5 text-[11px] leading-none text-text-faint sm:right-2"
                  style={{ top: (hour - startHour) * VERTICAL_HOUR_HEIGHT - 5 }}
                >
                  {String(hour).padStart(2, "0")}:00
                </span>
              ))}
            </div>

            {days.map((day, index) => {
              const laidOut = slotsByDay.get(day) ?? [];
              const isToday = day === todayWeekday;

              return (
                <div
                  key={day}
                  className={clsx(
                    "relative",
                    index > 0 && "border-l-[0.5px] border-hairline",
                    isToday && "bg-accent-soft/15",
                  )}
                  style={{ height: totalHeight }}
                >
                  {hours.map((hour) => (
                    <div
                      key={hour}
                      className="pointer-events-none absolute inset-x-0 border-t-[0.5px] border-hairline"
                      style={{ top: (hour - startHour) * VERTICAL_HOUR_HEIGHT }}
                      aria-hidden="true"
                    />
                  ))}

                  {laidOut.map((item) => {
                    const { slot } = item;
                    const mod = moduleById(slot.moduleId);
                    const c = mod ? moduleColor(mod.color) : null;
                    const rawTop = ((item.startMin - startMin) / 60) * VERTICAL_HOUR_HEIGHT;
                    const top = Math.min(rawTop, totalHeight - MIN_VERTICAL_BLOCK_HEIGHT);
                    const rawHeight = ((item.endMin - item.startMin) / 60) * VERTICAL_HOUR_HEIGHT;
                    const minHeight = Math.min(
                      Math.max(rawHeight, MIN_VERTICAL_BLOCK_HEIGHT),
                      totalHeight - top,
                    );
                    const weekTag = formatCompactWeeks(slot.weeks, teachingWeeks);

                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => onOpenClass(slot, null)}
                        title={slotTooltip(slot, mod)}
                        style={{
                          top,
                          minHeight,
                          left: `calc(${(item.lane / item.lanes) * 100}% + 2px)`,
                          width: `calc(${(1 / item.lanes) * 100}% - 4px)`,
                        }}
                        className={clsx(
                          "pressable absolute z-[5] flex flex-col justify-start rounded-[8px] border px-1.5 py-1 text-left text-[12px] leading-tight transition-shadow hover:z-20 hover:shadow-card focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                          c
                            ? clsx(c.soft, c.border, c.text)
                            : "border-hairline bg-surface-2 text-text",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-1">
                          <span
                            className={clsx(
                              "h-1.5 w-1.5 shrink-0 rounded-full",
                              c ? c.dot : "bg-text-muted",
                            )}
                            aria-hidden="true"
                          />
                          <span className="break-words font-mono font-semibold">
                            {mod ? mod.code : "Module"}
                          </span>
                        </div>
                        <p className="break-words font-medium">{lessonLabel(slot)}</p>
                        {slot.venue && (
                          <p className="break-words text-[11px] opacity-80">{slot.venue}</p>
                        )}
                        {weekTag && (
                          <p className="num break-words text-[10px] font-medium opacity-75">
                            {weekTag}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function TimetableView({ orientation, activeWeekOnly, onOpenClass }: TimetableViewProps) {
  const { slots, semester, moduleById, now } = useSemester();

  const visibleSlots = useMemo(() => {
    if (activeWeekOnly === null) return slots;
    return slots.filter((slot) => slot.weeks.includes(activeWeekOnly));
  }, [activeWeekOnly, slots]);

  const { startHour, endHour } = useMemo(
    () => computeHourRange(visibleSlots),
    [visibleSlots],
  );
  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, index) => startHour + index),
    [endHour, startHour],
  );
  const days = useMemo(() => computeTimetableDays(visibleSlots), [visibleSlots]);

  const slotsByDay = useMemo(() => {
    const grouped = new Map<Weekday, ClassSlot[]>();
    for (const slot of visibleSlots) {
      const list = grouped.get(slot.day);
      if (list) list.push(slot);
      else grouped.set(slot.day, [slot]);
    }
    const laid = new Map<Weekday, LaidOutSlot[]>();
    for (const [day, list] of grouped) {
      laid.set(day, layoutDaySlots(list));
    }
    return laid;
  }, [visibleSlots]);

  const legendModules = useMemo(() => {
    const seen = new Map<string, Module>();
    for (const slot of visibleSlots) {
      if (seen.has(slot.moduleId)) continue;
      const mod = moduleById(slot.moduleId);
      if (mod) seen.set(mod.id, mod);
    }
    return Array.from(seen.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [moduleById, visibleSlots]);

  const teachingWeeks = semester?.teachingWeeks ?? 13;
  const todayWeekday = isoWeekday(now);

  if (slots.length === 0) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="No classes yet"
        description="Import your timetable from NUSMods or add classes inside a module."
        action={
          <>
            <Link
              href="/settings#nusmods"
              className="pressable inline-flex h-11 shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-4 text-sm font-medium text-ink-fg hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Import from NUSMods
            </Link>
            <Link
              href="/modules"
              className="pressable inline-flex h-11 shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full bg-surface px-4 text-sm font-medium text-text shadow-card hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
              Go to Modules
            </Link>
          </>
        }
      />
    );
  }

  if (visibleSlots.length === 0) {
    return (
      <div className="surface-card px-4 py-8 text-center text-sm text-text-muted">
        {activeWeekOnly !== null
          ? `No classes scheduled in Week ${activeWeekOnly}.`
          : "No classes to display."}
      </div>
    );
  }

  return (
    <div>
      {orientation === "horizontal" ? (
        <HorizontalTimetable
          days={days}
          hours={hours}
          startHour={startHour}
          slotsByDay={slotsByDay}
          todayWeekday={todayWeekday}
          teachingWeeks={teachingWeeks}
          moduleById={moduleById}
          onOpenClass={onOpenClass}
        />
      ) : (
        <VerticalTimetable
          days={days}
          hours={hours}
          startHour={startHour}
          endHour={endHour}
          slotsByDay={slotsByDay}
          todayWeekday={todayWeekday}
          teachingWeeks={teachingWeeks}
          moduleById={moduleById}
          onOpenClass={onOpenClass}
        />
      )}

      {legendModules.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Modules">
          {legendModules.map((mod) => {
            const c = moduleColor(mod.color);
            return (
              <Link
                key={mod.id}
                href={`/modules/${mod.id}`}
                prefetch
                className="pressable inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs shadow-card transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <span className={clsx("h-2 w-2 shrink-0 rounded-full", c.dot)} aria-hidden="true" />
                <span className="shrink-0 font-mono font-medium text-text">{mod.code}</span>
                {mod.name && (
                  <span className="truncate text-text-muted">{mod.name}</span>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default TimetableView;
