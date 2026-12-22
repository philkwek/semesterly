"use client";

import Link from "next/link";
import clsx from "clsx";
import { CalendarDays, SquareCheck } from "lucide-react";
import { Card, ProgressRing } from "@/components/ui";
import { moduleColor } from "@/lib/colors";
import { formatDue } from "@/lib/dates";
import type { Module, Task } from "@/lib/types";

export interface ModuleCardProps {
  module: Module;
  /** All tasks belonging to this module. */
  tasks: Task[];
  now: Date;
}

function dueMs(task: Task): number {
  if (!task.due) return Number.POSITIVE_INFINITY;
  const ms = Date.parse(task.due);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

/**
 * Module card for the /modules grid: colour stripe, code + name, open task
 * count, next deadline, credits and a completion progress ring.
 */
export function ModuleCard({ module, tasks, now }: ModuleCardProps) {
  const colors = moduleColor(module.color);
  const openTasks = tasks.filter((task) => task.status !== "done");
  const doneCount = tasks.length - openTasks.length;
  const progress = tasks.length > 0 ? doneCount / tasks.length : 0;

  const datedOpen = openTasks
    .filter((task) => Number.isFinite(dueMs(task)))
    .sort((a, b) => dueMs(a) - dueMs(b));
  const nextTask =
    datedOpen.find((task) => dueMs(task) >= now.getTime()) ?? datedOpen[0] ?? null;
  const nextDue = nextTask?.due ?? null;
  const nextOverdue = nextDue !== null && Date.parse(nextDue) < now.getTime();

  const credits = module.credits != null && module.credits > 0 ? module.credits : null;

  return (
    <Link
      href={`/modules/${module.id}`}
      prefetch
      className="group block h-full rounded-2xl pressable focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      <Card
        interactive
        bare
        className="relative flex h-full flex-col overflow-hidden p-4 pl-5 sm:p-5 sm:pl-6"
      >
        <span
          className={clsx("absolute inset-y-0 left-0 w-[3px]", colors.dot)}
          aria-hidden="true"
        />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              {module.emoji && (
                <span className="shrink-0 text-lg leading-none" aria-hidden="true">
                  {module.emoji}
                </span>
              )}
              <h3 className="font-display truncate text-[20px] text-text">
                {module.code}
              </h3>
            </div>
            <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-text-muted">
              {module.name}
            </p>
          </div>

          <ProgressRing
            value={progress}
            size={44}
            strokeWidth={4}
            color={`var(--color-${module.color}-500)`}
            ariaLabel={
              tasks.length > 0
                ? `${doneCount} of ${tasks.length} tasks done`
                : "No tasks yet"
            }
            className="mt-0.5"
          >
            <span className="num text-[10px] font-semibold text-text-muted">
              {Math.round(progress * 100)}%
            </span>
          </ProgressRing>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <SquareCheck className="h-3.5 w-3.5 shrink-0 text-text-faint" aria-hidden="true" />
            {openTasks.length > 0 ? (
              <>
                <span className="num">{openTasks.length}</span> open task{openTasks.length === 1 ? "" : "s"}
              </>
            ) : (
              "All caught up"
            )}
          </span>

          {credits !== null && (
            <span>
              <span className="num">{credits}</span> credits
            </span>
          )}

          {nextTask && nextDue ? (
            <span
              className={clsx(
                "inline-flex items-center gap-1.5 whitespace-nowrap",
                nextOverdue ? "font-medium text-danger" : "text-text-muted",
              )}
            >
              <CalendarDays
                className={clsx(
                  "h-3.5 w-3.5 shrink-0",
                  nextOverdue ? "text-danger" : "text-text-faint",
                )}
                aria-hidden="true"
              />
              {nextOverdue ? (
                <span className="num">{formatDue(nextDue, now)}</span>
              ) : (
                <>
                  Next: <span className="num">{formatDue(nextDue, now)}</span>
                </>
              )}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-text-faint">
              <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              No deadlines
            </span>
          )}
        </div>
      </Card>
    </Link>
  );
}

export default ModuleCard;
