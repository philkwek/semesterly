"use client";

import clsx from "clsx";
import { ExternalLink, Flag, Repeat, Sun } from "lucide-react";
import { Checkbox, STATUS_LABEL, StatusCheckbox } from "@/components/ui";
import { KIND_META, PRIORITY_META } from "@/lib/colors";
import { formatDue, formatShortDate } from "@/lib/dates";
import type {
  AutomationRule,
  ID,
  ISODate,
  Module,
  Priority,
  Task,
  TaskStatus,
} from "@/lib/types";

const VIEW_CHIP_BASE =
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium";

function viewPriorityClass(priority: Priority): string {
  if (priority === 1) {
    return "border-danger/30 bg-danger-soft text-danger";
  }
  if (priority === 2) {
    return "border-warning/30 bg-warning-soft text-warning";
  }
  return "border-border bg-surface text-text-muted";
}

function viewFlagClass(priority: Priority): string {
  if (priority === 1) return "text-danger";
  if (priority === 2) return "text-warning";
  return "opacity-50";
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function dueLabel(task: Task, now: Date): string | null {
  if (!task.due) return null;
  const parsed = new Date(task.due);
  if (Number.isNaN(parsed.getTime())) return task.due;
  if (task.allDay) return `${formatShortDate(parsed)} · All day`;
  return formatDue(task.due, now);
}

export interface TaskSourceNoticesProps {
  task: Task;
  automationRule: AutomationRule | null;
}

/** Canvas / automation provenance notices shown in both view and edit modes. */
export function TaskSourceNotices({ task, automationRule }: TaskSourceNoticesProps) {
  return (
    <>
      {task.source === "canvas" && (
        <div className="flex items-start gap-2 rounded-2xl bg-surface-2 px-4 py-3 text-xs leading-relaxed text-text-muted">
          <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p>Synced from Canvas — edits to title/due may be overwritten on next sync.</p>
        </div>
      )}

      {task.source === "automation" && (
        <div className="flex items-start gap-2 rounded-2xl bg-surface-2 px-4 py-3 text-xs leading-relaxed text-text-muted">
          <Repeat className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 break-words">
            {automationRule
              ? `Created by automation · ${automationRule.titleTemplate}`
              : "Created by automation"}
          </p>
        </div>
      )}
    </>
  );
}

export interface TaskDetailsProps {
  task: Task;
  module: Module | null;
  automationRule: AutomationRule | null;
  now: Date;
  today: ISODate;
  onToggleSubtask: (subtaskId: ID, done: boolean) => void;
  onSetStatus: (status: TaskStatus) => void;
  onAddNotes: () => void;
}

/** Calm read-only summary of a task, with lightweight subtask toggling. */
export function TaskDetails({
  task,
  module: mod,
  automationRule,
  now,
  today,
  onToggleSubtask,
  onSetStatus,
  onAddNotes,
}: TaskDetailsProps) {
  const kindMeta = KIND_META[task.kind];
  const KindIcon = kindMeta.icon;
  const priorityMeta = PRIORITY_META[task.priority];

  const due = dueLabel(task, now);
  const weight = task.gradeWeight != null ? `${task.gradeWeight}% of final grade` : null;
  const url = task.url?.trim() ?? "";
  const hasDetails = Boolean(mod) || due !== null || weight !== null || url !== "";
  const hasNotes = task.notes.trim() !== "";
  const doneSubtasks = task.subtasks.filter((subtask) => subtask.done).length;

  return (
    <div className="flex flex-col gap-4 pb-1">
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <StatusCheckbox
            status={task.status}
            onCycle={onSetStatus}
            className="mt-[5px]"
            ariaLabel={`"${task.title}" is ${STATUS_LABEL[task.status]}. Change status`}
          />
          <h3
            className={clsx(
              "break-words text-xl font-semibold leading-snug",
              task.status === "done" ? "text-text-muted" : "text-text",
            )}
          >
            {task.title}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className={clsx(VIEW_CHIP_BASE, "border-border bg-surface text-text-muted")}>
            <KindIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {kindMeta.label}
          </span>
          {task.priority <= 2 && (
            <span className={clsx(VIEW_CHIP_BASE, viewPriorityClass(task.priority))}>
              <Flag
                className={clsx("h-3.5 w-3.5 shrink-0", viewFlagClass(task.priority))}
                fill="currentColor"
                aria-hidden="true"
              />
              {priorityMeta.label}
            </span>
          )}
          <span className={clsx(VIEW_CHIP_BASE, "border-border bg-surface text-text-muted")}>
            {STATUS_LABEL[task.status]}
          </span>
          {task.focusDate === today && (
            <span className={clsx(VIEW_CHIP_BASE, "border-border bg-surface text-text-muted")}>
              <Sun className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true" />
              Focus today
            </span>
          )}
        </div>
      </div>

      <TaskSourceNotices task={task} automationRule={automationRule} />

      {hasDetails && (
        <div className="surface-card flex flex-col gap-4 p-4 sm:p-5">
          {mod && (
            <div className="flex flex-col gap-1">
              <span className="label-mono">Module</span>
              <p className="break-words text-sm leading-relaxed text-text">
                {mod.code} — {mod.name}
              </p>
            </div>
          )}
          {due !== null && (
            <div className="flex flex-col gap-1">
              <span className="label-mono">Due</span>
              <p className="break-words text-sm leading-relaxed text-text">{due}</p>
            </div>
          )}
          {weight !== null && (
            <div className="flex flex-col gap-1">
              <span className="label-mono">Grade weight</span>
              <p className="break-words text-sm leading-relaxed text-text">{weight}</p>
            </div>
          )}
          {url !== "" && (
            <div className="flex flex-col gap-1">
              <span className="label-mono">Link</span>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="pressable inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-sm text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <span className="break-all">{hostLabel(url)}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>
      )}

      {task.subtasks.length > 0 && (
        <div className="surface-card">
          <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
            <span className="label-mono">Subtasks</span>
            <span className="num text-xs text-text-muted">
              {doneSubtasks}/{task.subtasks.length} done
            </span>
          </div>
          <ul className="divide-hairline border-t-[0.5px] border-hairline">
            {task.subtasks.map((subtask) => (
              <li
                key={subtask.id}
                className="flex min-h-[44px] items-center gap-2 px-4 py-1 sm:px-5"
              >
                <Checkbox
                  size="sm"
                  checked={subtask.done}
                  onChange={(checked) => onToggleSubtask(subtask.id, checked)}
                  ariaLabel={
                    subtask.done
                      ? `Mark "${subtask.title}" as not done`
                      : `Mark "${subtask.title}" as done`
                  }
                />
                <span
                  className={clsx(
                    "min-w-0 flex-1 break-words text-[15px]",
                    subtask.done ? "text-text-faint line-through" : "text-text",
                  )}
                >
                  {subtask.title}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="surface-card flex flex-col gap-2 p-4 sm:p-5">
        <span className="label-mono">Notes</span>
        {hasNotes ? (
          <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-text">
            {task.notes}
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-text-muted">No notes</p>
            <button
              type="button"
              onClick={onAddNotes}
              className="pressable inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-medium text-accent transition-colors ease-[var(--ease-out)] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              Add notes
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default TaskDetails;
