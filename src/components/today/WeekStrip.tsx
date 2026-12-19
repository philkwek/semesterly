"use client";

import Link from "next/link";
import { format } from "date-fns";
import clsx from "clsx";
import { CalendarDays } from "lucide-react";
import { Card } from "@/components/ui";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { moduleColor } from "@/lib/colors";
import {
  addDays,
  calendarDayDiff,
  formatShortDate,
  startOfWeek,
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
  const { settings } = useData();

  const weekStart = startOfWeek(now, settings.weekStartsOn);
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
    <section className="mb-8 sm:mb-10">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
          <h2 className="label-mono truncate">This week</h2>
          <span className="num hidden text-xs text-text-muted sm:inline">{rangeLabel}</span>
        </div>
        <Link
          href="/schedule"
          className="pressable inline-flex min-h-11 shrink-0 items-center rounded-full px-2.5 text-[13px] font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          Open schedule
        </Link>
      </div>

      <Card bare className="overflow-hidden">
        <div className="grid grid-cols-7 gap-1 px-2 pb-3 pt-2 sm:gap-2 sm:px-4">
          {days.map(({ date, iso, tasks: dayTasks }) => {
            const isToday = calendarDayDiff(now, date) === 0;
            const count = dayTasks.length;
            const dots = dayTasks.slice(0, MAX_DOTS);
            const extra = count - dots.length;

            return (
              <Link
                key={iso}
                href={`/schedule?date=${iso}&view=week`}
                aria-label={`${format(date, "EEEE d MMMM")} — ${count} ${count === 1 ? "task" : "tasks"} due. Open week view.`}
                aria-current={isToday ? "date" : undefined}
                className={clsx(
                  "pressable group flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  isToday
                    ? "bg-accent-soft ring-1 ring-accent/25"
                    : "hover:bg-surface-2",
                )}
              >
                <span
                  className={clsx(
                    "font-mono text-[10px] font-medium uppercase leading-4 tracking-[0.06em]",
                    isToday ? "text-accent" : "text-text-faint",
                  )}
                >
                  {format(date, "EEE")}
                </span>
                <span
                  className={clsx(
                    "num flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-medium transition-colors",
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
                          mod ? moduleColor(mod.color).dot : "bg-text-faint",
                        )}
                      />
                    );
                  })}
                  {extra > 0 && (
                    <span className="num text-[9px] font-medium leading-none text-text-faint">
                      +{extra}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </div>

        {total === 0 && (
          <p className="border-t-[0.5px] border-hairline px-4 py-2.5 text-center text-xs text-text-muted sm:px-5">
            No deadlines this week.
          </p>
        )}
      </Card>
    </section>
  );
}

export default WeekStrip;
