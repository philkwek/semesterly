"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  isToday,
  isValid,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { FIELD_BASE } from "./Input";
import { Popover } from "./Popover";
import { Button } from "./Button";

export interface DatePickerProps {
  /** "YYYY-MM-DD" or "". */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  ariaLabel?: string;
  className?: string;
  variant?: "field" | "ghost";
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Parses "YYYY-MM-DD" as a local date (never UTC). */
function parseDateValue(value?: string): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (!isValid(date)) return null;
  if (format(date, "yyyy-MM-dd") !== value) return null;
  return date;
}

function formatDateValue(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function formatFriendlyDate(date: Date): string {
  const base = format(date, "EEE, d MMM");
  return date.getFullYear() === new Date().getFullYear()
    ? base
    : `${base} ${date.getFullYear()}`;
}

function isOutOfRange(day: Date, minDate: Date | null, maxDate: Date | null): boolean {
  return Boolean(
    (minDate && isBefore(day, minDate)) || (maxDate && isAfter(day, maxDate)),
  );
}

function clampToRange(day: Date, minDate: Date | null, maxDate: Date | null): Date {
  if (minDate && isBefore(day, minDate)) return minDate;
  if (maxDate && isAfter(day, maxDate)) return maxDate;
  return day;
}

function resolveInitialDay(
  selected: Date | null,
  today: Date,
  minDate: Date | null,
  maxDate: Date | null,
): Date {
  if (selected && !isOutOfRange(selected, minDate, maxDate)) return selected;
  if (!isOutOfRange(today, minDate, maxDate)) return today;
  return clampToRange(selected ?? today, minDate, maxDate);
}

/**
 * Themed calendar date picker (replaces native date inputs). Uses local dates
 * and a Monday-first 6-week grid.
 */
export function DatePicker({
  value,
  onChange,
  id,
  placeholder = "No date",
  min,
  max,
  disabled = false,
  invalid = false,
  clearable = true,
  ariaLabel,
  className,
  variant = "field",
}: DatePickerProps) {
  const selectedDate = parseDateValue(value);
  const minDate = parseDateValue(min);
  const maxDate = parseDateValue(max);
  const today = startOfDay(new Date());

  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<Date>(() => startOfMonth(selectedDate ?? today));
  const [focusedDay, setFocusedDay] = useState<Date>(() =>
    resolveInitialDay(selectedDate, today, minDate, maxDate),
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  function openMenu() {
    if (disabled) return;
    const initial = resolveInitialDay(selectedDate, today, minDate, maxDate);
    setFocusedDay(initial);
    setViewMonth(startOfMonth(initial));
    setOpen(true);
  }

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function selectDate(day: Date) {
    onChange(formatDateValue(day));
    closeMenu(true);
  }

  function focusDay(next: Date) {
    const clamped = clampToRange(next, minDate, maxDate);
    setFocusedDay(clamped);
    if (!isSameMonth(clamped, viewMonth)) setViewMonth(startOfMonth(clamped));
  }

  function handleGridKeyDown(event: React.KeyboardEvent) {
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        focusDay(addDays(focusedDay, -1));
        return;
      case "ArrowRight":
        event.preventDefault();
        focusDay(addDays(focusedDay, 1));
        return;
      case "ArrowUp":
        event.preventDefault();
        focusDay(addDays(focusedDay, -7));
        return;
      case "ArrowDown":
        event.preventDefault();
        focusDay(addDays(focusedDay, 7));
        return;
      case "Home":
        event.preventDefault();
        focusDay(startOfWeek(focusedDay, { weekStartsOn: 1 }));
        return;
      case "End":
        event.preventDefault();
        focusDay(endOfWeek(focusedDay, { weekStartsOn: 1 }));
        return;
      case "PageUp":
        event.preventDefault();
        focusDay(subMonths(focusedDay, 1));
        return;
      case "PageDown":
        event.preventDefault();
        focusDay(addMonths(focusedDay, 1));
        return;
      case "Enter":
      case " ":
        event.preventDefault();
        if (!isOutOfRange(focusedDay, minDate, maxDate)) selectDate(focusedDay);
        return;
      case "Escape":
        return;
      default:
        return;
    }
  }

  // Tab moves within the popover; past either end returns to the trigger.
  function handlePopoverKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") return;
    const stops = event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not(:disabled):not([tabindex="-1"])',
    );
    if (event.target !== stops[event.shiftKey ? 0 : stops.length - 1]) return;
    event.preventDefault();
    closeMenu(true);
  }

  // Move DOM focus to the focused day whenever the grid moves.
  useEffect(() => {
    if (!open) return;
    // Stay on a month button so it can be pressed again.
    if (document.activeElement?.hasAttribute("data-month-nav")) return;
    const el = gridRef.current?.querySelector<HTMLElement>('[data-focused="true"]');
    el?.focus({ preventScroll: true });
  }, [open, viewMonth, focusedDay]);

  const monthStart = startOfMonth(viewMonth);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const days = Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));

  const prevMonth = subMonths(monthStart, 1);
  const nextMonth = addMonths(monthStart, 1);
  const canGoPrev = !minDate || !isBefore(endOfMonth(prevMonth), minDate);
  const canGoNext = !maxDate || !isAfter(startOfMonth(nextMonth), maxDate);
  const todayDisabled = isOutOfRange(today, minDate, maxDate);

  const triggerFieldClass = clsx(
    FIELD_BASE,
    "flex h-11 items-center gap-2 px-3.5 text-left",
    className,
  );
  const triggerGhostClass = clsx(
    "inline-flex h-9 max-w-full items-center gap-1.5 rounded-lg px-2.5 text-sm text-text transition-colors",
    "hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
    "disabled:cursor-not-allowed disabled:opacity-50",
    invalid && "text-danger",
    className,
  );

  const navButtonClass =
    "pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-30";

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (open) closeMenu();
          else openMenu();
        }}
        onKeyDown={(event) => {
          if (disabled || open) return;
          if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
            event.preventDefault();
            openMenu();
          }
        }}
        className={variant === "field" ? triggerFieldClass : triggerGhostClass}
      >
        <Calendar className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        <span
          className={clsx(
            "truncate",
            !selectedDate && "text-text-faint",
            selectedDate && "num",
          )}
        >
          {selectedDate ? formatFriendlyDate(selectedDate) : placeholder}
        </span>
      </button>

      <Popover
        open={open}
        onClose={() => closeMenu()}
        anchorRef={triggerRef}
        align="start"
        role="dialog"
        ariaLabel="Choose date"
        className="w-[19rem] p-2"
      >
        <div onKeyDown={handlePopoverKeyDown}>
          <div className="mb-1 flex items-center justify-between">
            <button
              type="button"
              data-month-nav
              aria-label="Previous month"
              disabled={!canGoPrev}
              onClick={() => focusDay(subMonths(focusedDay, 1))}
              className={navButtonClass}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="num text-sm font-medium text-text" aria-live="polite">
              {format(monthStart, "MMMM yyyy")}
            </div>
            <button
              type="button"
              data-month-nav
              aria-label="Next month"
              disabled={!canGoNext}
              onClick={() => focusDay(addMonths(focusedDay, 1))}
              className={navButtonClass}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-7" aria-hidden="true">
            {WEEKDAY_LABELS.map((label) => (
              <span
                key={label}
                className="flex h-8 items-center justify-center text-[10px] font-medium uppercase tracking-wide text-text-faint"
              >
                {label}
              </span>
            ))}
          </div>

          <div ref={gridRef} onKeyDown={handleGridKeyDown} className="grid grid-cols-7 gap-y-0.5">
            {days.map((day) => {
              const selected = selectedDate ? isSameDay(day, selectedDate) : false;
              const outside = !isSameMonth(day, viewMonth);
              const isTodayDay = isToday(day);
              const dayDisabled = isOutOfRange(day, minDate, maxDate);
              const focused = isSameDay(day, focusedDay);
              return (
                <button
                  key={format(day, "yyyy-MM-dd")}
                  type="button"
                  aria-label={format(day, "EEEE, d MMMM yyyy")}
                  aria-pressed={selected}
                  aria-current={isTodayDay ? "date" : undefined}
                  disabled={dayDisabled}
                  tabIndex={focused ? 0 : -1}
                  data-focused={focused ? "true" : undefined}
                  onClick={() => {
                    if (dayDisabled) return;
                    setFocusedDay(day);
                    selectDate(day);
                  }}
                  className={clsx(
                    "num flex h-9 w-9 items-center justify-center justify-self-center rounded-full text-[13px] transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    selected
                      ? clsx(
                          "bg-ink font-medium text-ink-fg",
                          isTodayDay && "ring-2 ring-accent ring-offset-2 ring-offset-surface",
                        )
                      : clsx(
                          outside ? "text-text-faint" : "text-text",
                          isTodayDay && "font-medium text-accent ring-1 ring-accent",
                          "hover:bg-surface-2",
                        ),
                    dayDisabled && "pointer-events-none opacity-30",
                  )}
                >
                  {day.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-1 flex items-center justify-between border-t border-hairline px-0.5 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={todayDisabled}
              onClick={() => {
                if (todayDisabled) return;
                setFocusedDay(today);
                setViewMonth(startOfMonth(today));
                selectDate(today);
              }}
            >
              Today
            </Button>
            {clearable && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!value}
                onClick={() => {
                  onChange("");
                  closeMenu(true);
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>
      </Popover>
    </>
  );
}

export default DatePicker;
