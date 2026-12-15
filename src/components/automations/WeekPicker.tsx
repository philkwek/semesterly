"use client";

import clsx from "clsx";
import { CalendarOff } from "lucide-react";
import { allTeachingWeeks, normalizeSortedWeeks } from "./format";

export interface WeekPickerProps {
  value: number[];
  onChange: (weeks: number[]) => void;
  /** Number of teaching weeks in the semester. Defaults to 13. */
  teachingWeeks?: number;
  disabled?: boolean;
  className?: string;
}

interface QuickAction {
  label: string;
  weeks: (all: number[]) => number[];
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: "All", weeks: (all) => all },
  { label: "Odd", weeks: (all) => all.filter((week) => week % 2 === 1) },
  { label: "Even", weeks: (all) => all.filter((week) => week % 2 === 0) },
  { label: "From week 2", weeks: (all) => all.filter((week) => week >= 2) },
  { label: "Clear", weeks: () => [] },
];

const QUICK_BUTTON =
  "inline-flex h-8 items-center rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-text-muted transition-colors " +
  "hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

/**
 * Teaching-week selector: one toggle chip per week plus quick presets
 * ("All", "Odd", "Even", "From week 2", "Clear").
 */
export function WeekPicker({
  value,
  onChange,
  teachingWeeks = 13,
  disabled = false,
  className,
}: WeekPickerProps) {
  const all = allTeachingWeeks(teachingWeeks);
  const selected = new Set(normalizeSortedWeeks(value).filter((week) => week <= teachingWeeks));
  const selectedCount = selected.size;

  const toggle = (week: number) => {
    const next = new Set(selected);
    if (next.has(week)) next.delete(week);
    else next.add(week);
    onChange(normalizeSortedWeeks(Array.from(next)).filter((w) => w <= teachingWeeks));
  };

  return (
    <div className={clsx("flex flex-col gap-2", className)}>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Week presets">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action.label}
            type="button"
            disabled={disabled}
            onClick={() =>
              onChange(
                normalizeSortedWeeks(action.weeks(all)).filter((w) => w <= teachingWeeks),
              )
            }
            className={QUICK_BUTTON}
          >
            {action.label}
          </button>
        ))}
        <span className="ml-auto text-[11px] tabular-nums text-text-faint">
          {selectedCount} of {all.length} selected
        </span>
      </div>

      <div
        className="grid grid-cols-7 gap-1.5"
        role="group"
        aria-label="Teaching weeks"
      >
        {all.map((week) => {
          const active = selected.has(week);
          return (
            <button
              key={week}
              type="button"
              aria-pressed={active}
              aria-label={`Week ${week}`}
              disabled={disabled}
              onClick={() => toggle(week)}
              className={clsx(
                "h-9 rounded-lg border text-xs font-medium tabular-nums transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                "disabled:cursor-not-allowed disabled:opacity-40",
                active
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              {week}
            </button>
          );
        })}
      </div>

      <p className="flex items-center gap-1.5 text-xs leading-snug text-text-muted">
        <CalendarOff className="h-3.5 w-3.5 shrink-0 text-text-faint" aria-hidden="true" />
        Recess week is skipped automatically.
      </p>
    </div>
  );
}

export default WeekPicker;
