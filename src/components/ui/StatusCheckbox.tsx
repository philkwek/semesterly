"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { motion } from "motion/react";
import { SPRING_TACTILE } from "@/lib/motion";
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
 * green with a check = done. Each click advances to the next status with spring feedback.
 */
export function StatusCheckbox({
  status,
  onCycle,
  size = "md",
  ariaLabel,
  className,
}: StatusCheckboxProps) {
  const next = nextStatus(status);
  const isDone = status === "done";

  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={isDone ? true : status === "doing" ? "mixed" : false}
      aria-label={ariaLabel ?? `Status: ${STATUS_LABEL[status]}. Mark as ${STATUS_LABEL[next]}`}
      title={`${STATUS_LABEL[status]} · click for ${STATUS_LABEL[next]}`}
      whileTap={{ scale: 0.85 }}
      transition={SPRING_TACTILE}
      onClick={(e) => {
        e.stopPropagation();
        onCycle(next);
      }}
      className={clsx(
        "group relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color,box-shadow] duration-150 ease-[var(--ease-out)]",
        "hover:scale-110 hover:shadow-[0_0_0_4px_var(--surface-2)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        "disabled:cursor-not-allowed",
        "after:absolute after:-inset-2.5 after:content-['']",
        size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]",
        status === "todo" &&
          "border-border-strong bg-transparent text-transparent hover:border-text-muted hover:bg-surface-2",
        status === "doing" &&
          "border-warning bg-warning-soft text-transparent hover:bg-warning/25",
        isDone && "border-transparent bg-success text-white hover:brightness-110",
        className,
      )}
    >
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{
          scale: isDone ? 1 : 0.45,
          opacity: isDone ? 1 : 0,
        }}
        transition={SPRING_TACTILE}
        className="inline-flex items-center justify-center"
      >
        <Check
          aria-hidden="true"
          strokeWidth={3.25}
          className={size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3"}
        />
      </motion.span>
    </motion.button>
  );
}

export default StatusCheckbox;
