"use client";

import { useCallback, useMemo, useState } from "react";
import clsx from "clsx";
import { SquareCheck } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";
import { getAcademicWeek, weekLabel } from "@/lib/academic";
import { moduleColor } from "@/lib/colors";
import type { ID, Module, Semester, Task } from "@/lib/types";
import { TaskEditor } from "./TaskEditor";
import { TaskRow } from "./TaskRow";

export type TaskGroupBy = "week" | "module";

export interface TaskListProps {
  tasks: Task[];
  groupBy: TaskGroupBy;
  /** Split each group by the other dimension (week ↔ module). */
  nested?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}

interface TaskGroup {
  key: string;
  /** Empty string means no header (used by groupBy "none"). */
  label: string;
  dotClassName?: string;
  tasks: Task[];
  /** Present when the group is split by the other dimension. */
  subgroups?: TaskGroup[];
}

function dueMs(task: Task): number {
  if (!task.due) return Number.POSITIVE_INFINITY;
  const ms = Date.parse(task.due);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

function compareTasks(a: Task, b: Task): number {
  // Completed tasks sit below open ones within the same group.
  const aDone = a.status === "done";
  if (aDone !== (b.status === "done")) return aDone ? 1 : -1;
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

function groupByModule(
  tasks: Task[],
  moduleById: (id: ID | null | undefined) => Module | null,
): TaskGroup[] {
  const map = new Map<string, TaskGroup>();
  for (const task of tasks) {
    const mod = moduleById(task.moduleId);
    const key = mod ? mod.id : "__none__";
    let group = map.get(key);
    if (!group) {
      group = {
        key: `module-${key}`,
        label: mod ? mod.code : "No module",
        dotClassName: mod ? moduleColor(mod.color).dot : undefined,
        tasks: [],
      };
      map.set(key, group);
    }
    group.tasks.push(task);
  }
  const groups = Array.from(map.entries());
  for (const [, group] of groups) group.tasks.sort(compareTasks);
  groups.sort(([ak, a], [bk, b]) => {
    if (ak === "__none__") return 1;
    if (bk === "__none__") return -1;
    return a.label.localeCompare(b.label);
  });
  return groups.map(([, group]) => group);
}

function groupByWeek(tasks: Task[], semester: Semester | null): TaskGroup[] {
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


function buildGroups(
  tasks: Task[],
  groupBy: TaskGroupBy,
  nested: boolean,
  semester: Semester | null,
  moduleById: (id: ID | null | undefined) => Module | null,
): TaskGroup[] {
  if (tasks.length === 0) return [];
  const outer =
    groupBy === "week" ? groupByWeek(tasks, semester) : groupByModule(tasks, moduleById);
  if (!nested) return outer;
  return outer.map((group) => ({
    ...group,
    subgroups:
      groupBy === "week"
        ? groupByModule(group.tasks, moduleById)
        : groupByWeek(group.tasks, semester),
  }));
}

/**
 * Grouped task list. Owns the TaskEditor sheet state; completed tasks appear
 * at the bottom of whichever group they belong to.
 */
export function TaskList({
  tasks,
  groupBy,
  nested = false,
  emptyTitle,
  emptyDescription,
}: TaskListProps) {
  const { moduleById, semester } = useSemester();
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const groups = useMemo(
    () => buildGroups(tasks, groupBy, nested, semester, moduleById),
    [tasks, groupBy, nested, semester, moduleById],
  );

  const handleOpen = useCallback((task: Task) => {
    setEditingTask(task);
    setEditorOpen(true);
  }, []);

  const handleClose = useCallback(() => {
    setEditorOpen(false);
    setEditingTask(null);
  }, []);

  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={SquareCheck}
        title={emptyTitle ?? "No tasks yet"}
        description={emptyDescription ?? "Add your first task to get started."}
      />
    );
  }

  const renderRows = (rows: Task[]) => (
    <div className="surface-card divide-hairline overflow-hidden">
      {rows.map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          module={moduleById(task.moduleId)}
          onOpen={handleOpen}
        />
      ))}
    </div>
  );

  return (
    <>
      {groups.map((group) => (
        <section key={group.key} className="mb-6 last:mb-0">
          <h2 className="label-mono sticky top-[4.25rem] z-20 -mx-1 mb-2 flex items-center gap-1.5 bg-bg px-1 py-1.5 sm:top-0">
            {group.dotClassName && (
              <span
                className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", group.dotClassName)}
                aria-hidden="true"
              />
            )}
            <span>{group.label}</span>
            <span className="num">{group.tasks.length}</span>
          </h2>
          {group.subgroups ? (
            <div className="flex flex-col gap-4">
              {group.subgroups.map((sub) => (
                <div key={sub.key}>
                  <h3 className="label-mono mb-1.5 flex items-center gap-1.5 px-1 normal-case tracking-normal text-text-muted">
                    {sub.dotClassName && (
                      <span
                        className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", sub.dotClassName)}
                        aria-hidden="true"
                      />
                    )}
                    <span>{sub.label}</span>
                    <span className="num">{sub.tasks.length}</span>
                  </h3>
                  {renderRows(sub.tasks)}
                </div>
              ))}
            </div>
          ) : (
            renderRows(group.tasks)
          )}
        </section>
      ))}

      <TaskEditor open={editorOpen} task={editingTask} onClose={handleClose} />
    </>
  );
}

export default TaskList;
