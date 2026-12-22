"use client";

import { useCallback, useMemo, useState } from "react";
import clsx from "clsx";
import { ChevronRight, SquareCheck } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Collapse, EmptyState } from "@/components/ui";
import { SPRING_DEFAULT, SPRING_SNAPPY } from "@/lib/motion";
import { useNow, useSemester } from "@/hooks/useSemester";
import { getAcademicWeek, weekLabel, type AcademicWeek } from "@/lib/academic";
import { moduleColor } from "@/lib/colors";
import { loadCollapsedGroups, saveCollapsedGroups } from "@/lib/collapsedGroups";
import type { ID, Module, Semester, Task } from "@/lib/types";
import { TaskEditor } from "./TaskEditor";
import { TaskRow } from "./TaskRow";

export type TaskGroupBy = "week" | "module";

export interface TaskListProps {
  tasks: Task[];
  groupBy: TaskGroupBy;
  /** Split each group by the other dimension (week ↔ module). */
  nested?: boolean;
  /** Namespaces remembered collapse state so different lists don't share it. Default "tasks". */
  collapseScope?: string;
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

/** Group key of the week a date falls in. Matches the `key` of groupByWeek's groups. */
function weekKey(week: AcademicWeek): string {
  return week.kind === "teaching" || week.kind === "exam"
    ? `week-${week.kind}-${week.week}`
    : `week-${week.kind}`;
}

function groupByWeek(tasks: Task[], semester: Semester | null): TaskGroup[] {
  const weekMap = new Map<string, { label: string; sortMs: number; tasks: Task[] }>();
  for (const task of tasks) {
    let key = "week-none";
    let label = "No date";
    let sortMs = Number.POSITIVE_INFINITY;

    if (task.due) {
      const dueDate = new Date(task.due);
      if (!Number.isNaN(dueDate.getTime())) {
        sortMs = dueDate.getTime();
        if (semester) {
          const academicWeek = getAcademicWeek(semester, dueDate);
          key = weekKey(academicWeek);
          label = weekLabel(academicWeek);
        } else {
          key = "week-scheduled";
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
      key,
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
  collapseScope = "tasks",
  emptyTitle,
  emptyDescription,
}: TaskListProps) {
  const { moduleById, semester } = useSemester();
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const now = useNow();
  // "before" and "after" span many weeks, so neither counts as the current one.
  const thisWeek = semester ? getAcademicWeek(semester, now) : null;
  const currentWeekKey =
    thisWeek && thisWeek.kind !== "before" && thisWeek.kind !== "after"
      ? weekKey(thisWeek)
      : null;

  const [collapsed, setCollapsed] = useState<Set<string>>(() => loadCollapsedGroups());

  const toggleCollapsed = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveCollapsedGroups(next);
      return next;
    });
  }, []);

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

  const renderHeader = (group: TaskGroup, id: string, level: 1 | 2) => {
    const isCollapsed = collapsed.has(id);
    const Heading = level === 1 ? "h2" : "h3";
    const isCurrentWeek = group.key === currentWeekKey;
    return (
      <Heading
        className={clsx(
          level === 1
            ? "sticky top-[4.25rem] z-20 -mx-1 mb-2 bg-bg px-1 py-1 font-mono text-base font-semibold text-text sm:top-0"
            : "mb-1.5 px-1 font-mono text-[0.8125rem] font-semibold text-text",
        )}
      >
        <button
          type="button"
          onClick={() => toggleCollapsed(id)}
          aria-expanded={!isCollapsed}
          aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${group.label}${isCurrentWeek ? " (this week)" : ""}`}
          className="flex min-h-[32px] w-full cursor-pointer items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={{ rotate: isCollapsed ? 0 : 90 }}
            transition={SPRING_SNAPPY}
            className="inline-flex shrink-0"
          >
            <ChevronRight className={level === 1 ? "h-4 w-4" : "h-3.5 w-3.5"} />
          </motion.span>
          {group.dotClassName && (
            <span
              className={clsx(
                "shrink-0 rounded-full",
                level === 1 ? "h-2.5 w-2.5" : "h-2 w-2",
                group.dotClassName,
              )}
              aria-hidden="true"
            />
          )}
          <span className={isCurrentWeek ? "text-accent" : undefined}>{group.label}</span>
          {isCurrentWeek && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-[0.6875rem] font-semibold leading-4 text-accent-fg">
              This week
            </span>
          )}
          <span className="num ml-auto shrink-0 pl-2 text-xs font-medium text-text-muted">
            {group.tasks.length} {group.tasks.length === 1 ? "task" : "tasks"}
          </span>
        </button>
      </Heading>
    );
  };

  const renderRows = (rows: Task[]) => (
    <div className="surface-card divide-hairline overflow-hidden">
      <AnimatePresence initial={false}>
        {rows.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            module={moduleById(task.moduleId)}
            onOpen={handleOpen}
          />
        ))}
      </AnimatePresence>
    </div>
  );

  return (
    <>
      <AnimatePresence initial={false} mode="wait">
        {tasks.length === 0 ? (
          <motion.div
            key="empty"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.12, ease: [0.32, 0.72, 0, 1] } }}
            transition={SPRING_SNAPPY}
          >
            <EmptyState
              icon={SquareCheck}
              title={emptyTitle ?? "No tasks yet"}
              description={emptyDescription ?? "Add your first task to get started."}
            />
          </motion.div>
        ) : (
          <motion.div
            key="groups"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12, ease: [0.32, 0.72, 0, 1] } }}
            transition={SPRING_SNAPPY}
          >
            <AnimatePresence initial={false}>
              {groups.map((group) => {
                const groupId = `${collapseScope}:${groupBy}:${group.key}`;
                return (
                  <motion.section
                    key={group.key}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, transition: { duration: 0.14 } }}
                    transition={SPRING_DEFAULT}
                    className="mb-6 last:mb-0"
                  >
                    {renderHeader(group, groupId, 1)}
                    <Collapse open={!collapsed.has(groupId)}>
                      {group.subgroups ? (
                        <div className="flex flex-col gap-4">
                          {group.subgroups.map((sub) => {
                            const subId = `${groupId}/${sub.key}`;
                            return (
                              <div key={sub.key}>
                                {renderHeader(sub, subId, 2)}
                                <Collapse open={!collapsed.has(subId)}>
                                  {renderRows(sub.tasks)}
                                </Collapse>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        renderRows(group.tasks)
                      )}
                    </Collapse>
                  </motion.section>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      <TaskEditor open={editorOpen} task={editingTask} onClose={handleClose} />
    </>
  );
}

export default TaskList;
