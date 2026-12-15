"use client";

import { useState } from "react";
import clsx from "clsx";
import { ChevronRight, SquareCheck } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";
import { getAcademicWeek, weekLabel } from "@/lib/academic";
import { moduleColor } from "@/lib/colors";
import { relativeBucket } from "@/lib/dates";
import type { RelativeBucket } from "@/lib/dates";
import type { ID, Module, Semester, Task } from "@/lib/types";
import { TaskEditor } from "./TaskEditor";
import { TaskRow } from "./TaskRow";

export type TaskGroupBy = "due" | "module" | "week" | "none";

export interface TaskListProps {
  tasks: Task[];
  groupBy: TaskGroupBy;
  emptyTitle?: string;
  emptyDescription?: string;
}

const BUCKET_ORDER: RelativeBucket[] = [
  "overdue",
  "today",
  "tomorrow",
  "thisWeek",
  "nextWeek",
  "later",
  "none",
];

const BUCKET_LABELS: Record<RelativeBucket, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  thisWeek: "This week",
  nextWeek: "Next week",
  later: "Later",
  none: "No date",
};

interface TaskGroup {
  key: string;
  /** Empty string means no header (used by groupBy "none"). */
  label: string;
  dotClassName?: string;
  tasks: Task[];
}

function dueMs(task: Task): number {
  if (!task.due) return Number.POSITIVE_INFINITY;
  const ms = Date.parse(task.due);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

function compareTasks(a: Task, b: Task): number {
  const ad = dueMs(a);
  const bd = dueMs(b);
  if (ad !== bd) {
    if (!Number.isFinite(ad)) return 1;
    if (!Number.isFinite(bd)) return -1;
    return ad - bd;
  }
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.title.localeCompare(b.title);
}

function buildGroups(
  tasks: Task[],
  groupBy: TaskGroupBy,
  now: Date,
  semester: Semester | null,
  moduleById: (id: ID | null | undefined) => Module | null,
): TaskGroup[] {
  if (tasks.length === 0) return [];

  if (groupBy === "none") {
    return [{ key: "all", label: "", tasks: [...tasks].sort(compareTasks) }];
  }

  if (groupBy === "due") {
    const buckets: Record<RelativeBucket, Task[]> = {
      overdue: [],
      today: [],
      tomorrow: [],
      thisWeek: [],
      nextWeek: [],
      later: [],
      none: [],
    };
    for (const task of tasks) {
      buckets[relativeBucket(task.due, now)].push(task);
    }
    return BUCKET_ORDER.filter((bucket) => buckets[bucket].length > 0).map((bucket) => ({
      key: bucket,
      label: BUCKET_LABELS[bucket],
      tasks: buckets[bucket].sort(compareTasks),
    }));
  }

  if (groupBy === "module") {
    const map = new Map<string, TaskGroup>();
    for (const task of tasks) {
      const mod = moduleById(task.moduleId);
      const key = mod ? mod.id : "__none__";
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          label: mod ? mod.code : "No module",
          dotClassName: mod ? moduleColor(mod.color).dot : undefined,
          tasks: [],
        };
        map.set(key, group);
      }
      group.tasks.push(task);
    }
    const groups = Array.from(map.values());
    for (const group of groups) group.tasks.sort(compareTasks);
    groups.sort((a, b) => {
      if (a.key === "__none__") return 1;
      if (b.key === "__none__") return -1;
      return a.label.localeCompare(b.label);
    });
    return groups;
  }

  // groupBy === "week"
  const weekMap = new Map<string, { label: string; sortMs: number; tasks: Task[] }>();
  for (const task of tasks) {
    let key = "none";
    let label = "No date";
    let sortMs = Number.POSITIVE_INFINITY;

    if (task.due) {
      const dueDate = new Date(task.due);
      if (!Number.isNaN(dueDate.getTime())) {
        sortMs = dueDate.getTime();
        if (semester) {
          const academicWeek = getAcademicWeek(semester, dueDate);
          key =
            academicWeek.kind === "teaching"
              ? `teaching-${academicWeek.week}`
              : academicWeek.kind === "exam"
                ? `exam-${academicWeek.week}`
                : academicWeek.kind;
          label = weekLabel(academicWeek);
        } else {
          key = "scheduled";
          label = "Scheduled";
        }
      }
    }

    let entry = weekMap.get(key);
    if (!entry) {
      entry = { label, sortMs, tasks: [] };
      weekMap.set(key, entry);
    } else if (sortMs < entry.sortMs) {
      entry.sortMs = sortMs;
    }
    entry.tasks.push(task);
  }

  return Array.from(weekMap.entries())
    .map(([key, entry]) => ({
      key: `week-${key}`,
      label: entry.label,
      sortMs: entry.sortMs,
      tasks: entry.tasks.sort(compareTasks),
    }))
    .sort((a, b) => {
      const aInf = !Number.isFinite(a.sortMs);
      const bInf = !Number.isFinite(b.sortMs);
      if (aInf && bInf) return 0;
      if (aInf) return 1;
      if (bInf) return -1;
      return a.sortMs - b.sortMs;
    })
    .map(({ key, label, tasks: groupTasks }) => ({ key, label, tasks: groupTasks }));
}

/**
 * Grouped task list. Owns the TaskEditor sheet state; completed tasks are
 * collected in a collapsible "Completed (n)" group at the bottom.
 */
export function TaskList({ tasks, groupBy, emptyTitle, emptyDescription }: TaskListProps) {
  const { moduleById, now, semester } = useSemester();
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [completedExpanded, setCompletedExpanded] = useState<boolean | null>(null);

  const openTasks = tasks.filter((task) => task.status !== "done");
  const doneTasks = tasks.filter((task) => task.status === "done");
  const groups = buildGroups(openTasks, groupBy, now, semester, moduleById);
  const completedOpen = completedExpanded ?? openTasks.length === 0;

  const handleOpen = (task: Task) => {
    setEditingTask(task);
    setEditorOpen(true);
  };

  const handleClose = () => {
    setEditorOpen(false);
    setEditingTask(null);
  };

  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={SquareCheck}
        title={emptyTitle ?? "No tasks yet"}
        description={emptyDescription ?? "Add your first task to get started."}
      />
    );
  }

  return (
    <>
      {groups.map((group) => (
        <section key={group.key} className="mb-5 last:mb-0">
          {group.label !== "" && (
            <h2 className="sticky top-[4.25rem] z-20 -mx-2 mb-1.5 flex items-center gap-1.5 bg-bg/90 px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint backdrop-blur-sm sm:top-0">
              {group.dotClassName && (
                <span
                  className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", group.dotClassName)}
                  aria-hidden="true"
                />
              )}
              <span>{group.label}</span>
              <span className="font-medium tabular-nums text-text-faint/70">
                {group.tasks.length}
              </span>
            </h2>
          )}
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {group.tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                module={moduleById(task.moduleId)}
                onOpen={handleOpen}
              />
            ))}
          </div>
        </section>
      ))}

      {doneTasks.length > 0 && (
        <section className="mb-5 last:mb-0">
          <button
            type="button"
            onClick={() => setCompletedExpanded(!completedOpen)}
            aria-expanded={completedOpen}
            className="mb-1.5 flex items-center gap-1.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint transition-colors hover:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <ChevronRight
              className={clsx(
                "h-3.5 w-3.5 shrink-0 transition-transform",
                completedOpen && "rotate-90",
              )}
              aria-hidden="true"
            />
            <span>Completed ({doneTasks.length})</span>
          </button>
          {completedOpen && (
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {doneTasks
                .slice()
                .sort(compareTasks)
                .map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    module={moduleById(task.moduleId)}
                    onOpen={handleOpen}
                  />
                ))}
            </div>
          )}
        </section>
      )}

      <TaskEditor open={editorOpen} task={editingTask} onClose={handleClose} />
    </>
  );
}

export default TaskList;
