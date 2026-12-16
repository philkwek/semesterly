"use client";

import { useMemo } from "react";
import clsx from "clsx";
import { Plus, Sun, Target } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Badge, Card } from "@/components/ui";
import { SPRING_SNAPPY } from "@/lib/motion";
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
    <section className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Target className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
          <h2 className="label-mono">Focus</h2>
          {focused.length > 0 && (
            <Badge tone="neutral" className="num">
              {focused.length}
            </Badge>
          )}
        </div>
        <span className="shrink-0 text-xs text-text-muted">Pinned for today</span>
      </div>

      <Card bare className="overflow-hidden">
        <div className="flex flex-col divide-hairline px-1 py-1 sm:px-2">
          <AnimatePresence initial={false} mode="wait">
            {focused.length === 0 ? (
              <motion.div
                key="empty"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
                transition={SPRING_SNAPPY}
              >
                <SectionEmpty
                  icon={Sun}
                  title="Nothing in focus yet"
                  description={
                    suggestions.length > 0
                      ? "Add a suggested task below, or pin any task from its menu."
                      : "Pin tasks you want to work on today from their menu."
                  }
                  className={clsx(suggestions.length > 0 ? "pb-4 pt-5" : "pb-7 pt-5")}
                />
              </motion.div>
            ) : (
              <div key="list" className="flex flex-col divide-hairline">
                <AnimatePresence initial={false}>
                  {focused.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      module={moduleById(task.moduleId)}
                      onOpen={onOpenTask}
                      compact
                    />
                  ))}
                </AnimatePresence>
              </div>
            )}
          </AnimatePresence>
        </div>

        {suggestions.length > 0 && (
          <div className="border-t-[0.5px] border-hairline bg-bg-subtle px-4 py-3 sm:px-5">
            <p className="label-mono mb-2 flex items-center gap-1.5">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add to focus
            </p>
            <div className="flex flex-wrap gap-1.5">
              <AnimatePresence mode="popLayout">
                {suggestions.map((task) => {
                  const mod = moduleById(task.moduleId);
                  const dueLabel = task.due ? formatDue(task.due, now) : "";
                  return (
                    <motion.button
                      key={task.id}
                      layout="position"
                      type="button"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.88 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        void setFocus(task, true);
                      }}
                      title={`Add "${task.title}" to today's focus${dueLabel ? ` · ${dueLabel}` : ""}`}
                      className="pressable group inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-xs text-text-muted ring-1 ring-hairline transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:min-h-0"
                    >
                      <span
                        className={clsx(
                          "h-1.5 w-1.5 shrink-0 rounded-full",
                          mod ? moduleColor(mod.color).dot : "bg-text-faint",
                        )}
                        aria-hidden="true"
                      />
                      <span className="max-w-[11rem] truncate font-medium text-text">
                        {task.title}
                      </span>
                      <Plus
                        className="h-3 w-3 shrink-0 opacity-60 transition-opacity group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}

export default FocusCard;
