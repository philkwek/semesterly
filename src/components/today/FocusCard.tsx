"use client";

import { useMemo } from "react";
import clsx from "clsx";
import { Plus, Sun, Target } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { TaskRow, useTaskActions } from "@/components/tasks";
import { useSemester } from "@/hooks/useSemester";
import { moduleColor } from "@/lib/colors";
import { formatDue, toISODate } from "@/lib/dates";
import type { Task } from "@/lib/types";
import { SectionEmpty } from "./SectionEmpty";

const DAY_MS = 86_400_000;

function dueMs(task: Task): number {
  if (!task.due) return Number.POSITIVE_INFINITY;
  const ms = Date.parse(task.due);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

function compareTasks(a: Task, b: Task): number {
  const ad = dueMs(a);
  const bd = dueMs(b);
  if (ad !== bd) return ad - bd;
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.title.localeCompare(b.title);
}

export interface FocusCardProps {
  onOpenTask: (task: Task) => void;
}

export function FocusCard({ onOpenTask }: FocusCardProps) {
  const { tasks, now, moduleById } = useSemester();
  const { setFocus } = useTaskActions();

  const todayIso = toISODate(now);

  const { focused, suggestions } = useMemo(() => {
    const focusedTasks = tasks
      .filter((task) => task.status !== "done" && task.focusDate === todayIso)
      .sort(compareTasks);

    const nowMs = now.getTime();
    const soonLimit = nowMs + 3 * DAY_MS;
    const suggestionTasks = tasks
      .filter((task) => {
        if (task.status === "done") return false;
        if (task.focusDate === todayIso) return false;
        if (!task.due) return false;
        const ms = Date.parse(task.due);
        if (!Number.isFinite(ms)) return false;
        // Overdue or due within the next three days.
        return ms <= soonLimit;
      })
      .sort(compareTasks)
      .slice(0, 3);

    return { focused: focusedTasks, suggestions: suggestionTasks };
  }, [now, tasks, todayIso]);

  return (
    <Card bare className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-4 sm:px-5">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight text-text">Focus</h2>
          {focused.length > 0 && <Badge tone="accent">{focused.length}</Badge>}
        </div>
        <span className="text-xs text-text-muted">Pinned for today</span>
      </div>

      {focused.length === 0 ? (
        <SectionEmpty
          icon={Sun}
          title="Nothing in focus yet"
          description={
            suggestions.length > 0
              ? "Add one of the tasks below, or pin any task from its menu."
              : "Pin the tasks you want to move today from any task menu."
          }
          className={clsx(suggestions.length > 0 ? "pb-4 pt-5" : "pb-7 pt-5")}
        />
      ) : (
        <div className="flex flex-col px-1 py-1 sm:px-2">
          {focused.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              module={moduleById(task.moduleId)}
              onOpen={onOpenTask}
              compact
            />
          ))}
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="border-t border-border bg-surface-2/30 px-4 py-3 sm:px-5">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add to focus
          </p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((task) => {
              const mod = moduleById(task.moduleId);
              const dueLabel = task.due ? formatDue(task.due, now) : "";
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => {
                    void setFocus(task, true);
                  }}
                  title={`Add "${task.title}" to today's focus${dueLabel ? ` · ${dueLabel}` : ""}`}
                  className="group inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs text-text-muted transition-colors hover:border-accent/40 hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <span
                    className={clsx(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      mod ? moduleColor(mod.color).dot : "bg-text-faint",
                    )}
                    aria-hidden="true"
                  />
                  <span className="max-w-[11rem] truncate font-medium text-text group-hover:text-accent">
                    {task.title}
                  </span>
                  <Plus
                    className="h-3 w-3 shrink-0 opacity-60 transition-opacity group-hover:opacity-100"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}

export default FocusCard;
