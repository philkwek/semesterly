"use client";

import Link from "next/link";
import { format } from "date-fns";
import clsx from "clsx";
import { CalendarDays } from "lucide-react";
import { Card } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";
import { moduleColor } from "@/lib/colors";
import {
  addDays,
  calendarDayDiff,
  formatShortDate,
  startOfISOWeek,
  toISODate,
} from "@/lib/dates";
import type { Module, Task } from "@/lib/types";

const MAX_DOTS = 3;

function compareTasks(a: Task, b: Task): number {
  const ad = a.due ? Date.parse(a.due) : Number.POSITIVE_INFINITY;
  const bd = b.due ? Date.parse(b.due) : Number.POSITIVE_INFINITY;
  if (ad !== bd && Number.isFinite(ad) && Number.isFinite(bd)) return ad - bd;
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.title.localeCompare(b.title);
}

export function WeekStrip() {
  const { tasks, now, moduleById } = useSemester();

  const weekStart = startOfISOWeek(now);
  const weekEnd = addDays(weekStart, 6);

  const byDay = new Map<string, Task[]>();
  for (const task of tasks) {
    if (task.status === "done" || !task.due) continue;
    const due = new Date(task.due);
    if (Number.isNaN(due.getTime())) continue;
    const key = toISODate(due);
    const list = byDay.get(key);
    if (list) list.push(task);
    else byDay.set(key, [task]);
  }

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStart, index);
    const iso = toISODate(date);
    const dayTasks = (byDay.get(iso) ?? []).sort(compareTasks);
    return { date, iso, tasks: dayTasks };
  });

  const total = days.reduce((sum, day) => sum + day.tasks.length, 0);

  const rangeLabel =
    weekStart.getFullYear() !== weekEnd.getFullYear()
      ? `${formatShortDate(weekStart)} – ${format(weekEnd, "d MMM yyyy")}`
      : `${formatShortDate(weekStart)} – ${formatShortDate(weekEnd)}`;

  return (
    <Card bare className="mb-5 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-4 sm:px-5">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight text-text">This week</h2>
          <span className="hidden text-xs text-text-muted sm:inline">{rangeLabel}</span>
        </div>
        <Link
          href="/calendar"
          className="rounded-lg px-1.5 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          Open calendar
        </Link>
      </div>

      <div className="grid grid-cols-7 gap-1 px-2 pb-3 pt-2 sm:gap-2 sm:px-4">
        {days.map(({ date, iso, tasks: dayTasks }) => {
          const isToday = calendarDayDiff(now, date) === 0;
          const count = dayTasks.length;
          const dots = dayTasks.slice(0, MAX_DOTS);
          const extra = count - dots.length;

          return (
            <Link
              key={iso}
              href={`/calendar?date=${iso}&view=day`}
              aria-label={`${format(date, "EEEE d MMMM")} — ${count} ${count === 1 ? "task" : "tasks"} due. Open day view.`}
              aria-current={isToday ? "date" : undefined}
              className={clsx(
                "group flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                isToday
                  ? "bg-accent-soft ring-1 ring-accent/25"
                  : "hover:bg-surface-2",
              )}
            >
              <span
                className={clsx(
                  "text-[10px] font-semibold uppercase tracking-wide",
                  isToday ? "text-accent" : "text-text-faint",
                )}
              >
                {format(date, "EEE")}
              </span>
              <span
                className={clsx(
                  "flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums transition-colors",
                  isToday
                    ? "bg-accent text-accent-fg"
                    : "text-text group-hover:bg-surface",
                )}
              >
                {date.getDate()}
              </span>
              <span className="flex h-2.5 items-center justify-center gap-0.5" aria-hidden="true">
                {dots.map((task) => {
                  const mod: Module | null = moduleById(task.moduleId);
                  return (
                    <span
                      key={task.id}
                      className={clsx(
                        "h-1.5 w-1.5 rounded-full",
                        mod ? moduleColor(mod.color).dot : "bg-accent",
                      )}
                    />
                  );
                })}
                {extra > 0 && (
                  <span className="text-[9px] font-semibold leading-none text-text-faint">
                    +{extra}
                  </span>
                )}
              </span>
            </Link>
          );
        })}
      </div>

      {total === 0 && (
        <p className="border-t border-border px-4 py-2.5 text-center text-xs text-text-muted sm:px-5">
          No deadlines this week — a good time to get ahead.
        </p>
      )}
    </Card>
  );
}

export default WeekStrip;
