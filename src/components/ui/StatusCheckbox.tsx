"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import type { TaskStatus } from "@/lib/types";

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "Not done",
  doing: "In-progress",
  done: "Done",
};

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  todo: "doing",
  doing: "done",
  done: "todo",
};

export function nextStatus(status: TaskStatus): TaskStatus {
  return NEXT_STATUS[status];
}

export interface StatusCheckboxProps {
  status: TaskStatus;
  /** Called with the next status in the cycle: Not done → In-progress → Done → Not done. */
  onCycle: (next: TaskStatus) => void;
  size?: "sm" | "md";
  ariaLabel?: string;
  className?: string;
}

/**
 * Three-state task checkbox. Grey ring = not done, yellow ring = in-progress,
 * green with a check = done. Each click advances to the next status.
 */
export function StatusCheckbox({
  status,
  onCycle,
  size = "md",
  ariaLabel,
  className,
}: StatusCheckboxProps) {
  const next = nextStatus(status);

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={status === "done" ? true : status === "doing" ? "mixed" : false}
      aria-label={ariaLabel ?? `Status: ${STATUS_LABEL[status]}. Mark as ${STATUS_LABEL[next]}`}
      title={`${STATUS_LABEL[status]} · click for ${STATUS_LABEL[next]}`}
      onClick={(e) => {
        e.stopPropagation();
        onCycle(next);
      }}
      className={clsx(
        "group relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color,transform,box-shadow] duration-150 ease-[var(--ease-out)]",
        "hover:scale-110 hover:shadow-[0_0_0_4px_var(--surface-2)] active:scale-95",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        "disabled:cursor-not-allowed",
        "after:absolute after:-inset-2.5 after:content-['']",
        size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]",
        status === "todo" &&
          "border-border-strong bg-transparent text-transparent hover:border-text-muted hover:bg-surface-2",
        status === "doing" &&
          "border-warning bg-warning-soft text-transparent hover:bg-warning/25",
        status === "done" && "border-transparent bg-success text-white hover:brightness-110",
        className,
      )}
    >
      <Check
        aria-hidden="true"
        strokeWidth={3.25}
        className={clsx(
          "transition-all duration-200 ease-out",
          size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3",
          status === "done" ? "scale-100 opacity-100" : "scale-50 opacity-0",
        )}
      />
    </button>
  );
}

export default StatusCheckbox;
