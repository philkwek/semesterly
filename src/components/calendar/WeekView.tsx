"use client";

import { useEffect, useMemo, useRef } from "react";
import { format } from "date-fns";
import clsx from "clsx";
import type { OpenClass } from "./ClassDetailsSheet";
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
const BADGE_SIZE = 16;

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

/**
 * Markers whose pill would cover a block are grouped under that block (the
 * rightmost one, if several) to be drawn as a corner badge. The rest stay pills.
 */
function groupMarkers(blocks: CalendarItem[], lanes: Lane[], markers: CalendarItem[]) {
  const badges = new Map<number, CalendarItem[]>();
  const pills: CalendarItem[] = [];
  for (const marker of markers) {
    const pillTop = markerTop(marker);
    let host = -1;
    blocks.forEach((block, index) => {
      const { top, height } = blockPosition(block);
      if (pillTop >= top + height || pillTop + MARKER_HEIGHT <= top) return;
      if (host === -1 || (lanes[index]?.lane ?? 0) > (lanes[host]?.lane ?? 0)) host = index;
    });
    if (host === -1) pills.push(marker);
    else badges.set(host, [...(badges.get(host) ?? []), marker]);
  }
  return { badges, pills };
}

function markerLabel(item: CalendarItem): string {
  return `${item.title} · due ${format(item.start, "HH:mm")}`;
}

/** One task: a dot that opens it. Several: a count with a native picker over it. */
function MarkerBadge({
  items,
  dotClass,
  style,
  onOpenTask,
}: {
  items: CalendarItem[];
  dotClass: string;
  style: React.CSSProperties;
  onOpenTask: (task: Task) => void;
}) {
  const label = items.map(markerLabel).join("\n");
  const className = clsx(
    "absolute z-10 flex items-center justify-center rounded-full border-[0.5px] border-hairline bg-surface text-[10px] font-semibold text-text shadow-card focus-within:ring-2 focus-within:ring-accent/50 hover:bg-surface-2",
    items.every((item) => item.done) && "opacity-55",
  );
  const size = { ...style, width: BADGE_SIZE, height: BADGE_SIZE };

  if (items.length === 1) {
    const task = items[0].task;
    return (
      <button
        type="button"
        onClick={() => task && onOpenTask(task)}
        title={label}
        aria-label={label}
        style={size}
        className={clsx(className, "pressable focus-visible:outline-none")}
      >
        <span className={clsx("h-2 w-2 rounded-full", dotClass)} aria-hidden="true" />
      </button>
    );
  }

  return (
    <div title={label} style={size} className={className}>
      <span className="num" aria-hidden="true">
        {items.length}
      </span>
      <select
        value=""
        onChange={(event) => {
          const task = items.find((item) => item.id === event.target.value)?.task;
          if (task) onOpenTask(task);
        }}
        aria-label={`${items.length} tasks due`}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="" disabled>
          Tasks due
        </option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {markerLabel(item)}
          </option>
        ))}
      </select>
    </div>
  );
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
          {mod && <span className="truncate font-mono font-medium">{mod.code}</span>}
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
            mod ? moduleColor(mod.color).dot : "bg-text-muted",
          )}
          aria-hidden="true"
        />
        <span className="truncate font-medium">{item.title}</span>
      </div>
      {item.end && (
        <p className="num truncate opacity-80">
          {format(item.start, "HH:mm")}–{format(item.end, "HH:mm")}
        </p>
      )}
    </>
  );
}

export interface WeekViewProps {
  days: Date[];
  onOpenTask: (task: Task) => void;
  onOpenClass: OpenClass;
}

export function WeekView({ days, onOpenTask, onOpenClass }: WeekViewProps) {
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
      <div className="surface-card overflow-hidden">
        <div
          ref={scrollRef}
          className="max-h-[70dvh] min-h-[24rem] overflow-y-auto sm:max-h-[calc(100dvh-15rem)]"
        >
          {/* Sticky header: day names + all-day row */}
          <div className="material sticky top-0 z-30 border-b-[0.5px] border-hairline">
            <div className="grid" style={{ gridTemplateColumns: columns }}>
              <div aria-hidden="true" />
              {days.map((day) => {
                const isToday = calendarDayDiff(now, day) === 0;
                return (
                  <div
                    key={toISODate(day)}
                    className={clsx(
                      "flex flex-col items-center gap-0.5 border-l-[0.5px] border-hairline px-1 py-2",
                      isToday && "bg-accent-soft/60",
                    )}
                  >
                    <span
                      className={clsx(
                        "label-mono",
                        isToday && "text-accent",
                      )}
                    >
                      {format(day, "EEE")}
                    </span>
                    <span
                      className={clsx(
                        "num flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-semibold",
                        isToday ? "bg-accent text-accent-fg" : "text-text",
                      )}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid border-t-[0.5px] border-hairline" style={{ gridTemplateColumns: columns }}>
              <div className="num py-1.5 pr-2 text-right text-[10px] leading-tight text-text-faint">
                All day
              </div>
              {days.map((day) => {
                const iso = toISODate(day);
                const dayItems = allDayByDay.get(iso) ?? [];
                return (
                  <div
                    key={iso}
                    className="min-h-[2.25rem] min-w-0 border-l-[0.5px] border-hairline p-0.5"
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
                              "pressable flex w-full min-w-0 items-center gap-1 rounded-[8px] px-1 py-0.5 text-left text-[10px] font-medium leading-tight transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                              c ? clsx(c.soft, c.text) : "bg-surface-2 text-text-muted",
                              item.done && "line-through opacity-50",
                            )}
                          >
                            <span
                              className={clsx(
                                "h-1.5 w-1.5 shrink-0 rounded-full",
                                c ? c.dot : "bg-text-muted",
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
                  className="num absolute right-1.5 text-[11px] leading-none text-text-faint sm:right-2"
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
              const { badges, pills } = groupMarkers(blocks, lanes, markers);
              const isToday = calendarDayDiff(now, day) === 0;
              const showNowLine = isToday && nowMinutes >= START_MIN && nowMinutes <= END_MIN;

              return (
                <div
                  key={iso}
                  className={clsx(
                    "relative border-l-[0.5px] border-hairline",
                    isToday && "bg-accent-soft/20",
                  )}
                  style={{ height: TOTAL_HEIGHT }}
                >
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      className="pointer-events-none absolute inset-x-0 border-t-[0.5px] border-hairline"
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
                      : "border-hairline bg-surface-2 text-text";
                    const blockClass = clsx(
                      "absolute z-[5] flex flex-col justify-start overflow-hidden rounded-[8px] border px-1.5 py-1 text-left text-[12px] leading-tight sm:text-[13px]",
                      colorClasses,
                      item.done && "opacity-55",
                    );
                    const label = `${mod ? `${mod.code} · ` : ""}${item.title} · ${format(
                      item.start,
                      "HH:mm",
                    )}–${format(item.end ?? item.start, "HH:mm")}`;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (item.task) onOpenTask(item.task);
                          else if (item.slot) onOpenClass(item.slot, item.start);
                        }}
                        title={label}
                        style={style}
                        className={clsx(
                          blockClass,
                          "pressable transition-shadow hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                        )}
                      >
                        <BlockContent item={item} mod={mod} />
                      </button>
                    );
                  })}

                  {Array.from(badges, ([index, grouped]) => {
                    const { top } = blockPosition(blocks[index]);
                    const lane: Lane = lanes[index] ?? { lane: 0, lanes: 1 };
                    const moduleId = grouped[0].moduleId;
                    const mod: Module | null = moduleId ? moduleById(moduleId) : null;
                    return (
                      <MarkerBadge
                        key={grouped[0].id}
                        items={grouped}
                        dotClass={mod ? moduleColor(mod.color).dot : "bg-text-muted"}
                        style={{
                          // Straddles the top edge so it never covers the module code.
                          top: top - BADGE_SIZE / 2,
                          left: `calc(${((lane.lane + 1) / lane.lanes) * 100}% - ${BADGE_SIZE + 1}px)`,
                        }}
                        onOpenTask={onOpenTask}
                      />
                    );
                  })}

                  {pills.map((item) => {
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
                        title={markerLabel(item)}
                        style={{ top: markerTop(item) }}
                        className={clsx(
                          "pressable absolute inset-x-0.5 z-10 flex min-w-0 items-center gap-1 rounded-[8px] border-[0.5px] border-hairline bg-surface px-1 py-0.5 text-left text-[11px] font-medium leading-tight shadow-card transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                          item.done && "opacity-55",
                        )}
                      >
                        <span
                          className={clsx(
                            "h-1.5 w-1.5 shrink-0 rounded-full",
                            c ? c.dot : "bg-text-muted",
                          )}
                          aria-hidden="true"
                        />
                        <span className="num shrink-0 text-text-muted">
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
                      <span className="-ml-1 h-2 w-2 shrink-0 rounded-full bg-accent" />
                      <span className="h-px flex-1 bg-accent" />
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
          Nothing scheduled. Use the + button to add a task.
        </p>
      )}
    </div>
  );
}

export default WeekView;
