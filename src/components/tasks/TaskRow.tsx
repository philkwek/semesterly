"use client";

import { memo } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { SPRING_DEFAULT } from "@/lib/motion";
import {
  CalendarDays,
  Cloud,
  Copy,
  Ellipsis,
  ExternalLink,
  Flag,
  ListChecks,
  Repeat,
  Sun,
  Trash2,
} from "lucide-react";
import { Menu, ModuleBadge, STATUS_LABEL, StatusCheckbox } from "@/components/ui";
import type { MenuItem } from "@/components/ui";
import { useNow } from "@/hooks/useSemester";
import { KIND_META, PRIORITY_META } from "@/lib/colors";
import { formatDue, toISODate } from "@/lib/dates";
import type { Module, Task } from "@/lib/types";
import { useTaskActions } from "./useTaskActions";

const DAY_MS = 86_400_000;

export interface TaskRowProps {
  ref?: React.Ref<HTMLDivElement>;
  task: Task;
  module: Module | null;
  onOpen: (task: Task) => void;
  compact?: boolean;
  /** Show the module badge in the meta line. Defaults to true. */
  showModule?: boolean;
}

/**
 * One compact task row: module-coloured checkbox, title, meta line and an
 * actions menu (Focus today / Duplicate / Delete). Clicking the row opens the
 * task editor.
 */
export const TaskRow = memo(function TaskRow({
  ref,
  task,
  module,
  onOpen,
  compact = false,
  showModule = true,
}: TaskRowProps) {
  const now = useNow();
  const { setStatus, setFocus, remove, duplicate } = useTaskActions();

  const isDone = task.status === "done";
  const dueMs = task.due ? Date.parse(task.due) : Number.NaN;
  const hasDue = task.due !== null && Number.isFinite(dueMs);
  const nowMs = now.getTime();
  const overdue = hasDue && !isDone && dueMs < nowMs;
  const dueSoon = hasDue && !isDone && !overdue && dueMs - nowMs <= DAY_MS;

  const today = toISODate(now);
  const focusedToday = task.focusDate === today;

  const kindMeta = KIND_META[task.kind];
  const KindIcon = kindMeta.icon;

  const subtaskTotal = task.subtasks.length;
  const subtaskDone = task.subtasks.filter((subtask) => subtask.done).length;

  const menuItems: MenuItem[] = [
    {
      label: focusedToday ? "Remove from Today" : "Focus today",
      icon: Sun,
      onSelect: () => {
        void setFocus(task, !focusedToday);
      },
    },
    {
      label: "Duplicate",
      icon: Copy,
      onSelect: () => {
        void duplicate(task);
      },
    },
    {
      label: "Delete",
      icon: Trash2,
      danger: true,
      separatorBefore: true,
      onSelect: () => {
        void remove(task);
      },
    },
  ];

  const handleRowClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("a, button, [role='menu'], input, select, textarea")
    ) {
      return;
    }
    onOpen(task);
  };

  return (
    <motion.div
      ref={ref}
      layout="position"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{
        layout: SPRING_DEFAULT,
        height: SPRING_DEFAULT,
        opacity: { duration: 0.18, ease: [0.32, 0.72, 0, 1] },
      }}
      className="overflow-hidden"
    >
      <div
        onClick={handleRowClick}
        className={clsx(
          "group relative flex min-h-[44px] cursor-pointer items-center gap-2 px-4 transition-colors duration-150 ease-[var(--ease-out)] hover:bg-surface-2/60 active:bg-surface-2/90 sm:gap-3",
          compact ? "py-2" : "py-3",
        )}
      >
      <StatusCheckbox
        status={task.status}
        onCycle={(next) => {
          void setStatus(task, next);
        }}
        size={compact ? "sm" : "md"}
        ariaLabel={`"${task.title}" is ${STATUS_LABEL[task.status]}. Change status`}
      />

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          {task.priority <= 2 && (
            <Flag
              className={clsx(
                "h-3.5 w-3.5 shrink-0",
                task.priority === 1 ? "text-danger" : "text-warning",
              )}
              fill="currentColor"
              aria-label={`${PRIORITY_META[task.priority].label} priority`}
            />
          )}
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOpen(task);
            }}
            className={clsx(
              "min-w-0 flex-1 truncate rounded-sm text-left font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              compact ? "text-[13px]" : "text-[15px] leading-5",
              isDone ? "text-text-faint line-through opacity-70" : "text-text",
            )}
          >
            {task.title}
          </button>
        </div>

        <div
          className={clsx(
            "mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted",
            isDone && "opacity-60",
          )}
        >
          {showModule && module && <ModuleBadge module={module} />}

          <span title={kindMeta.label} className="inline-flex items-center text-text-faint">
            <KindIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">{kindMeta.label}</span>
          </span>

          {hasDue && task.due && (
            <span
              className={clsx(
                "num whitespace-nowrap",
                overdue
                  ? "font-medium text-danger"
                  : dueSoon
                    ? "font-medium text-warning"
                    : isDone
                      ? "text-text-faint"
                      : "text-text-muted",
              )}
            >
              {formatDue(task.due, now)}
            </span>
          )}

          {subtaskTotal > 0 && (
            <span
              className="num inline-flex items-center gap-1"
              title={`${subtaskDone} of ${subtaskTotal} subtasks done`}
            >
              <ListChecks className="h-3 w-3" aria-hidden="true" />
              {subtaskDone}/{subtaskTotal}
            </span>
          )}

          {task.gradeWeight != null && (
            <span className="num" title="Grade weight">
              {task.gradeWeight}%
            </span>
          )}

          {task.source === "canvas" &&
            (task.url ? (
              <a
                href={task.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => event.stopPropagation()}
                aria-label="Open in Canvas"
                title="Open in Canvas"
                className="inline-flex items-center rounded-sm text-text-faint transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : (
              <span title="Synced from Canvas" className="inline-flex items-center text-text-faint">
                <Cloud className="h-3 w-3" aria-hidden="true" />
                <span className="sr-only">Synced from Canvas</span>
              </span>
            ))}

          {task.source === "automation" && (
            <span title="Created by automation" className="inline-flex items-center text-text-faint">
              <Repeat className="h-3 w-3" aria-hidden="true" />
              <span className="sr-only">Created by automation</span>
            </span>
          )}

          {task.source === "nusmods" && (
            <span title="Imported from NUSMods" className="inline-flex items-center text-text-faint">
              <CalendarDays className="h-3 w-3" aria-hidden="true" />
              <span className="sr-only">Imported from NUSMods</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
        <Menu
          trigger={<Ellipsis className="h-4 w-4" aria-hidden="true" />}
          items={menuItems}
          align="end"
          ariaLabel={`Actions for ${task.title}`}
        />
      </div>
      </div>
    </motion.div>
  );
});

export default TaskRow;
