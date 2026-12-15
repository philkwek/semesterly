"use client";

import { useMemo } from "react";
import clsx from "clsx";
import { AlertTriangle, CalendarClock, CircleCheck, Clock, type LucideIcon } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { TaskRow } from "@/components/tasks";
import { useSemester } from "@/hooks/useSemester";
import { calendarDayDiff } from "@/lib/dates";
import type { Module, Task } from "@/lib/types";
import { SectionEmpty } from "./SectionEmpty";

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

interface TaskSectionCardProps {
  title: string;
  icon: LucideIcon;
  tone?: "danger" | "default";
  description?: string;
  tasks: Task[];
  moduleById: (id: string | null | undefined) => Module | null;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyDescription: string;
  onOpenTask: (task: Task) => void;
}

function TaskSectionCard({
  title,
  icon: Icon,
  tone = "default",
  description,
  tasks,
  moduleById,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  onOpenTask,
}: TaskSectionCardProps) {
  const danger = tone === "danger";
  return (
    <Card bare className={clsx("overflow-hidden", danger && "border-danger/30")}>
      <div
        className={clsx(
          "flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5",
          danger && "bg-danger-soft/60",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Icon
            className={clsx("h-4 w-4 shrink-0", danger ? "text-danger" : "text-text-muted")}
            aria-hidden="true"
          />
          <h2
            className={clsx(
              "truncate text-sm font-semibold tracking-tight",
              danger ? "text-danger" : "text-text",
            )}
          >
            {title}
          </h2>
          {tasks.length > 0 && (
            <Badge tone={danger ? "danger" : "neutral"}>{tasks.length}</Badge>
          )}
        </div>
        {description && (
          <span
            className={clsx(
              "shrink-0 text-xs",
              danger ? "text-danger/80" : "text-text-muted",
            )}
          >
            {description}
          </span>
        )}
      </div>

      {tasks.length === 0 ? (
        <SectionEmpty icon={emptyIcon} title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="flex flex-col px-1 py-1 sm:px-2">
          {tasks.map((task) => (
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
    </Card>
  );
}

export interface TaskSectionsProps {
  onOpenTask: (task: Task) => void;
}

export function TaskSections({ onOpenTask }: TaskSectionsProps) {
  const { tasks, now, moduleById } = useSemester();

  const { overdue, dueToday, comingUp } = useMemo(() => {
    const overdueTasks: Task[] = [];
    const todayTasks: Task[] = [];
    const upcomingTasks: Task[] = [];

    for (const task of tasks) {
      if (task.status === "done" || !task.due) continue;
      const due = new Date(task.due);
      if (Number.isNaN(due.getTime())) continue;
      const diff = calendarDayDiff(now, due);
      if (diff < 0) overdueTasks.push(task);
      else if (diff === 0) todayTasks.push(task);
      else if (diff <= 7) upcomingTasks.push(task);
    }

    overdueTasks.sort(compareTasks);
    todayTasks.sort(compareTasks);
    upcomingTasks.sort(compareTasks);
    return { overdue: overdueTasks, dueToday: todayTasks, comingUp: upcomingTasks };
  }, [now, tasks]);

  return (
    <div className="flex flex-col gap-5">
      {overdue.length > 0 && (
        <TaskSectionCard
          title="Overdue"
          icon={AlertTriangle}
          tone="danger"
          description="Catch these up first"
          tasks={overdue}
          moduleById={moduleById}
          emptyIcon={CircleCheck}
          emptyTitle="Nothing overdue"
          emptyDescription="You are all caught up."
          onOpenTask={onOpenTask}
        />
      )}

      <TaskSectionCard
        title="Due today"
        icon={Clock}
        tasks={dueToday}
        moduleById={moduleById}
        emptyIcon={CircleCheck}
        emptyTitle="Nothing due today"
        emptyDescription="A clear day — check what is coming up next."
        onOpenTask={onOpenTask}
      />

      <TaskSectionCard
        title="Coming up"
        icon={CalendarClock}
        description="Next 7 days"
        tasks={comingUp}
        moduleById={moduleById}
        emptyIcon={CalendarClock}
        emptyTitle="Nothing on the horizon"
        emptyDescription="No deadlines in the next 7 days."
        onOpenTask={onOpenTask}
      />
    </div>
  );
}

export default TaskSections;
