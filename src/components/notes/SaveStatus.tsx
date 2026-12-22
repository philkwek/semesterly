"use client";

import clsx from "clsx";
import type { AutosaveStatus } from "./autosaveController";

export interface SaveStatusProps {
  status: AutosaveStatus;
  onRetry?: () => void;
  className?: string;
}

const STATUS_COPY: Record<"dirty" | "saving" | "saved" | "offline", string> = {
  dirty: "Saving...",
  saving: "Saving...",
  saved: "Saved",
  offline: "Saved offline, will sync",
};

export function SaveStatus({ status, onRetry, className }: SaveStatusProps) {
  if (status === "idle") return null;

  return (
    <div
      aria-live="polite"
      className={clsx(
        "inline-flex min-h-5 items-center gap-2 text-xs text-text-muted",
        className,
      )}
    >
      {status === "error" ? (
        <>
          <span className="text-danger">Not saved</span>
          <button
            type="button"
            onClick={onRetry}
            className="pressable rounded-full px-2 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            Try again
          </button>
        </>
      ) : (
        <span>{STATUS_COPY[status]}</span>
      )}
    </div>
  );
}
