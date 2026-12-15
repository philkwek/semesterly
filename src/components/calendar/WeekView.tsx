"use client";

import { useEffect, useMemo, useRef } from "react";
import { format } from "date-fns";
import clsx from "clsx";
import { useSemester } from "@/hooks/useSemester";
import {
  assignLanes,
  buildCalendarItems,
  type CalendarItem,
  type Lane,
} from "@/lib/calendarItems";
import { moduleColor } from "@/lib/colors";
import { calendarDayDiff, toISODate } from "@/lib/dates";
import type { Module, Task } from "@/lib/types";

const START_HOUR = 8;
const END_HOUR = 22;
const HOUR_HEIGHT = 56;
const START_MIN = START_HOUR * 60;
const END_MIN = END_HOUR * 60;
const TOTAL_HEIGHT = (END_HOUR - START_HOUR) * HOUR_HEIGHT;
const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, index) => START_HOUR + index);
const MIN_BLOCK_HEIGHT = 20;
const MARKER_HEIGHT = 18;

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function pushToMap(map: Map<string, CalendarItem[]>, key: string, item: CalendarItem): void {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

function blockPosition(item: CalendarItem): { top: number; height: number } {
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

function markerTop(item: CalendarItem): number {
  const due = minutesOfDay(item.start);
  const clamped = clamp(due, START_MIN, END_MIN);
  const top = ((clamped - START_MIN) / 60) * HOUR_HEIGHT;
  return clamp(top, 0, TOTAL_HEIGHT - MARKER_HEIGHT);
}

function BlockContent({ item, mod }: { item: CalendarItem; mod: Module | null }) {
  const slot = item.slot;
  if (item.kind === "class" && slot) {
    return (
      <>
        <div className="flex min-w-0 items-center gap-1">
          {mod && (
            <span
              className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", moduleColor(mod.color).dot)}
              aria-hidden="true"
            />
          )}
          {mod && <span className="truncate font-semibold">{mod.code}</span>}
        </div>
        <p className="truncate">{slot.lessonType}</p>
        {slot.venue && <p className="truncate opacity-80">{slot.venue}</p>}
      </>
    );
  }
  return (
    <>
      <div className="flex min-w-0 items-center gap-1">
        <span
          className={clsx(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            mod ? moduleColor(mod.color).dot : "bg-accent",
          )}
          aria-hidden="true"
        />
        <span className="truncate font-semibold">{item.title}</span>
      </div>
      {item.end && (
        <p className="truncate tabular-nums opacity-80">
          {format(item.start, "HH:mm")}–{format(item.end, "HH:mm")}
        </p>
      )}
    </>
  );
}

export interface WeekViewProps {
  days: Date[];
  onOpenTask: (task: Task) => void;
}

export function WeekView({ days, onOpenTask }: WeekViewProps) {
  const { tasks, slots, semester, moduleById, now } = useSemester();
  const scrollRef = useRef<HTMLDivElement>(null);
  const didScrollRef = useRef(false);

  const rangeStart = days[0];
  const rangeEnd = days[days.length - 1];

  const items = useMemo(
    () => buildCalendarItems({ tasks, slots, semester, from: rangeStart, to: rangeEnd }),
    [rangeEnd, rangeStart, semester, slots, tasks],
  );

  const { allDayByDay, timedByDay } = useMemo(() => {
    const allDay = new Map<string, CalendarItem[]>();
    const timed = new Map<string, CalendarItem[]>();
    for (const item of items) {
      const iso = toISODate(item.start);
      if (item.kind === "task" && item.allDay) pushToMap(allDay, iso, item);
      else pushToMap(timed, iso, item);
    }
    return { allDayByDay: allDay, timedByDay: timed };
  }, [items]);

  // On first render, bring the current time (or the top of the day) into view.
  useEffect(() => {
    if (didScrollRef.current) return;
    const el = scrollRef.current;
    if (!el || days.length === 0) return;
    didScrollRef.current = true;
    const todayVisible = days.some((day) => calendarDayDiff(now, day) === 0);
    if (!todayVisible) return;
    const minutes = minutesOfDay(now);
    if (minutes < START_MIN || minutes > END_MIN) return;
    el.scrollTop = Math.max(0, ((minutes - START_MIN) / 60) * HOUR_HEIGHT - 96);
  }, [days, now]);

  const columns = `3rem repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`;
  const nowMinutes = minutesOfDay(now);

  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div
          ref={scrollRef}
          className="max-h-[70dvh] min-h-[24rem] overflow-y-auto sm:max-h-[calc(100dvh-15rem)]"
        >
          {/* Sticky header: day names + all-day row */}
          <div className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm">
            <div className="grid" style={{ gridTemplateColumns: columns }}>
              <div aria-hidden="true" />
              {days.map((day) => {
                const isToday = calendarDayDiff(now, day) === 0;
                return (
                  <div
                    key={toISODate(day)}
                    className={clsx(
                      "flex flex-col items-center gap-0.5 border-l border-border/60 px-1 py-2",
                      isToday && "bg-accent-soft/60",
                    )}
                  >
                    <span
                      className={clsx(
                        "text-[10px] font-semibold uppercase tracking-wide",
                        isToday ? "text-accent" : "text-text-faint",
                      )}
                    >
                      {format(day, "EEE")}
                    </span>
                    <span
                      className={clsx(
                        "flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums",
                        isToday ? "bg-accent text-accent-fg" : "text-text",
                      )}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid border-t border-border/60" style={{ gridTemplateColumns: columns }}>
              <div className="py-1.5 pr-2 text-right text-[10px] font-medium leading-tight text-text-faint">
                All day
              </div>
              {days.map((day) => {
                const iso = toISODate(day);
                const dayItems = allDayByDay.get(iso) ?? [];
                return (
                  <div
                    key={iso}
                    className="min-h-[2.25rem] min-w-0 border-l border-border/60 p-0.5"
                  >
                    <div className="flex flex-col gap-0.5">
                      {dayItems.map((item) => {
                        const mod: Module | null = item.moduleId
                          ? moduleById(item.moduleId)
                          : null;
                        const c = mod ? moduleColor(mod.color) : null;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (item.task) onOpenTask(item.task);
                            }}
                            title={item.title}
                            className={clsx(
                              "flex w-full min-w-0 items-center gap-1 rounded-md px-1 py-0.5 text-left text-[10px] font-medium leading-tight transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                              c ? clsx(c.soft, c.text) : "bg-surface-2 text-text-muted",
                              item.done && "line-through opacity-50",
                            )}
                          >
                            <span
                              className={clsx(
                                "h-1.5 w-1.5 shrink-0 rounded-full",
                                c ? c.dot : "bg-accent",
                              )}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Time grid 08:00–22:00 */}
          <div className="grid pt-2" style={{ gridTemplateColumns: columns }}>
            <div className="relative" style={{ height: TOTAL_HEIGHT }} aria-hidden="true">
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className="absolute right-1.5 text-[10px] font-medium tabular-nums leading-none text-text-faint sm:right-2"
                  style={{ top: (hour - START_HOUR) * HOUR_HEIGHT - 5 }}
                >
                  {String(hour).padStart(2, "0")}:00
                </span>
              ))}
            </div>

            {days.map((day) => {
              const iso = toISODate(day);
              const dayTimed = timedByDay.get(iso) ?? [];
              const blocks = dayTimed.filter(
                (item) => item.kind === "class" || item.end !== null,
              );
              const markers = dayTimed.filter(
                (item) => item.kind === "task" && item.end === null,
              );
              const lanes = assignLanes(
                blocks.map((item) => ({
                  startMs: item.start.getTime(),
                  endMs: (item.end ?? item.start).getTime(),
                })),
              );
              const isToday = calendarDayDiff(now, day) === 0;
              const showNowLine = isToday && nowMinutes >= START_MIN && nowMinutes <= END_MIN;

              return (
                <div
                  key={iso}
                  className={clsx(
                    "relative border-l border-border/60",
                    isToday && "bg-accent-soft/20",
                  )}
                  style={{ height: TOTAL_HEIGHT }}
                >
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      className="pointer-events-none absolute inset-x-0 border-t border-border/50"
                      style={{ top: (hour - START_HOUR) * HOUR_HEIGHT }}
                      aria-hidden="true"
                    />
                  ))}

                  {blocks.map((item, index) => {
                    const lane: Lane = lanes[index] ?? { lane: 0, lanes: 1 };
                    const mod: Module | null = item.moduleId
                      ? moduleById(item.moduleId)
                      : null;
                    const c = mod ? moduleColor(mod.color) : null;
                    const { top, height } = blockPosition(item);
                    const style: React.CSSProperties = {
                      top,
                      height,
                      left: `calc(${(lane.lane / lane.lanes) * 100}% + 2px)`,
                      width: `calc(${(1 / lane.lanes) * 100}% - 4px)`,
                    };
                    const colorClasses = c
                      ? clsx(c.soft, c.border, c.text)
                      : "border-border bg-surface-2 text-text";
                    const blockClass = clsx(
                      "absolute z-[5] overflow-hidden rounded-lg border px-1.5 py-1 text-left text-[10px] leading-tight sm:text-[11px]",
                      colorClasses,
                      item.done && "opacity-55",
                    );
                    const label = `${mod ? `${mod.code} · ` : ""}${item.title} · ${format(
                      item.start,
                      "HH:mm",
                    )}–${format(item.end ?? item.start, "HH:mm")}`;

                    if (item.kind === "task" && item.task) {
                      const task = item.task;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onOpenTask(task)}
                          title={label}
                          style={style}
                          className={clsx(
                            blockClass,
                            "transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                          )}
                        >
                          <BlockContent item={item} mod={mod} />
                        </button>
                      );
                    }

                    return (
                      <div key={item.id} title={label} style={style} className={blockClass}>
                        <BlockContent item={item} mod={mod} />
                      </div>
                    );
                  })}

                  {markers.map((item) => {
                    const mod: Module | null = item.moduleId
                      ? moduleById(item.moduleId)
                      : null;
                    const c = mod ? moduleColor(mod.color) : null;
                    const task = item.task;
                    if (!task) return null;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onOpenTask(task)}
                        title={`${item.title} · due ${format(item.start, "HH:mm")}`}
                        style={{ top: markerTop(item) }}
                        className={clsx(
                          "absolute inset-x-0.5 z-10 flex min-w-0 items-center gap-1 rounded-md border border-border bg-surface px-1 py-0.5 text-left text-[10px] font-medium leading-tight shadow-sm transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                          item.done && "opacity-55",
                        )}
                      >
                        <span
                          className={clsx(
                            "h-1.5 w-1.5 shrink-0 rounded-full",
                            c ? c.dot : "bg-accent",
                          )}
                          aria-hidden="true"
                        />
                        <span className="shrink-0 tabular-nums text-text-muted">
                          {format(item.start, "HH:mm")}
                        </span>
                        <span
                          className={clsx(
                            "min-w-0 truncate",
                            item.done ? "text-text-faint line-through" : "text-text",
                          )}
                        >
                          {item.title}
                        </span>
                      </button>
                    );
                  })}

                  {showNowLine && (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                      style={{ top: ((nowMinutes - START_MIN) / 60) * HOUR_HEIGHT }}
                      aria-hidden="true"
                    >
                      <span className="-ml-1 h-2 w-2 shrink-0 rounded-full bg-danger" />
                      <span className="h-px flex-1 bg-danger" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {items.length === 0 && (
        <p className="mt-3 text-center text-xs text-text-muted">
          Nothing scheduled in these days — a clear stretch. Use the + button to add a task.
        </p>
      )}
    </div>
  );
}

export default WeekView;
