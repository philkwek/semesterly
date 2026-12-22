"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Check, Clock } from "lucide-react";
import { FIELD_BASE } from "./Input";
import { Popover } from "./Popover";
import {
  formatTime12h,
  minutesToTime,
  parseTimeInput,
  timeToMinutes,
} from "./timeParse";

export interface TimePickerProps {
  /** "HH:mm" 24h or "". */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  /** Minutes between options. */
  step?: number;
  disabled?: boolean;
  invalid?: boolean;
  ariaLabel?: string;
  className?: string;
  variant?: "field" | "ghost";
  /** If set, show a first option with this label that sets "". */
  emptyLabel?: string;
}

interface TimeOption {
  value: string;
  label: string;
}

/**
 * Themed time picker (replaces native time inputs): typed time entry plus a
 * scrollable list of step-aligned times, with full keyboard navigation.
 */
export function TimePicker({
  value,
  onChange,
  id,
  placeholder = "Time",
  step = 15,
  disabled = false,
  invalid = false,
  ariaLabel,
  className,
  variant = "field",
  emptyLabel,
}: TimePickerProps) {
  const valueMinutes = value ? timeToMinutes(value) : null;
  const normalizedValue = valueMinutes !== null ? minutesToTime(valueMinutes) : "";

  const options = useMemo<TimeOption[]>(() => {
    const safeStep = Number.isFinite(step) && step >= 1 ? Math.floor(step) : 15;
    const times: TimeOption[] = [];
    for (let minutes = 0; minutes < 24 * 60; minutes += safeStep) {
      const time = minutesToTime(minutes);
      times.push({ value: time, label: formatTime12h(time) });
    }
    if (normalizedValue && !times.some((option) => option.value === normalizedValue)) {
      times.push({ value: normalizedValue, label: formatTime12h(normalizedValue) });
    }
    times.sort((a, b) => (timeToMinutes(a.value) ?? 0) - (timeToMinutes(b.value) ?? 0));
    return emptyLabel ? [{ value: "", label: emptyLabel }, ...times] : times;
  }, [emptyLabel, normalizedValue, step]);

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"text" | "list">("list");
  const [invalidText, setInvalidText] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const typedRef = useRef(false);
  const listboxId = useId();

  const activeOption =
    activeIndex >= 0 && activeIndex < options.length ? options[activeIndex] : undefined;
  const activeOptionId =
    open && activeOption ? `${listboxId}-opt-${activeIndex}` : undefined;

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    setInvalidText(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function commitTyped() {
    if (!typedRef.current) return;
    typedRef.current = false;
    const next = !text.trim() && emptyLabel ? "" : parseTimeInput(text);
    if (next !== null && next !== normalizedValue) onChange(next);
  }

  function openMenu() {
    if (disabled) return;
    typedRef.current = false;
    const selectedIndex = options.findIndex((option) => option.value === normalizedValue);
    setText(normalizedValue ? formatTime12h(normalizedValue) : "");
    setInvalidText(false);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setMode("list");
    setOpen(true);
  }

  function selectTime(next: string) {
    onChange(next);
    setOpen(false);
    setInvalidText(false);
    triggerRef.current?.focus();
  }

  function moveActive(direction: 1 | -1) {
    typedRef.current = false;
    setMode("list");
    setInvalidText(false);
    const len = options.length;
    if (len === 0) return;
    const index =
      activeIndex < 0
        ? direction === 1
          ? 0
          : len - 1
        : (activeIndex + direction + len) % len;
    setActiveIndex(index);
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (disabled) return;

    if (!open) {
      if (
        event.key === "Enter" ||
        event.key === " " ||
        event.key === "ArrowDown" ||
        event.key === "ArrowUp"
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveActive(1);
        return;
      case "ArrowUp":
        event.preventDefault();
        moveActive(-1);
        return;
      case "Home":
        event.preventDefault();
        typedRef.current = false;
        setMode("list");
        setInvalidText(false);
        setActiveIndex(options.length ? 0 : -1);
        return;
      case "End":
        event.preventDefault();
        typedRef.current = false;
        setMode("list");
        setInvalidText(false);
        setActiveIndex(options.length ? options.length - 1 : -1);
        return;
      case "Enter": {
        event.preventDefault();
        if (mode === "text") {
          if (!text.trim() && emptyLabel) {
            selectTime("");
            return;
          }
          const parsed = parseTimeInput(text);
          if (parsed !== null) selectTime(parsed);
          else setInvalidText(true);
        } else if (activeOption) {
          selectTime(activeOption.value);
        }
        return;
      }
      case "Tab":
        commitTyped();
        closeMenu(true);
        return;
      case "Escape":
        typedRef.current = false;
        return;
      default:
        return;
    }
  }

  useEffect(() => {
    if (!open) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.select();
  }, [open]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = listboxRef.current?.querySelector<HTMLElement>(
      `[data-opt-index="${activeIndex}"]`,
    );
    el?.scrollIntoView?.({ block: "nearest" });
  }, [open, activeIndex]);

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

  const hasValue = normalizedValue !== "";
  const displayLabel = hasValue ? formatTime12h(normalizedValue) : (emptyLabel ?? placeholder);

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (open) {
            commitTyped();
            closeMenu();
          } else openMenu();
        }}
        onKeyDown={handleKeyDown}
        className={variant === "field" ? triggerFieldClass : triggerGhostClass}
      >
        <Clock className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        <span
          className={clsx(
            "truncate",
            !hasValue && !emptyLabel && "text-text-faint",
            hasValue && "num",
          )}
        >
          {displayLabel}
        </span>
      </button>

      <Popover
        open={open}
        onClose={(reason) => {
          if (reason === "outside") commitTyped();
          closeMenu();
        }}
        anchorRef={triggerRef}
        align="start"
        matchWidth={variant === "field"}
        className={clsx("overflow-hidden p-1", variant === "ghost" && "w-[13rem]")}
      >
        <div onKeyDown={handleKeyDown}>
          <div className="p-1 pb-1.5">
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(event) => {
                typedRef.current = true;
                setText(event.target.value);
                setMode("text");
                setInvalidText(false);
              }}
              placeholder="e.g. 9:30 PM"
              aria-label="Type a time"
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              aria-invalid={invalidText || undefined}
              autoComplete="off"
              spellCheck={false}
              className={clsx(
                "h-9 w-full rounded-[8px] border bg-surface-2 px-2.5 text-base text-text placeholder:text-text-faint transition-[border-color,box-shadow] focus:outline-none focus:ring-2 sm:text-sm",
                invalidText
                  ? "border-danger focus:border-danger focus:ring-danger/20"
                  : "border-border focus:border-accent focus:ring-accent/50",
              )}
            />
          </div>

          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel ?? "Times"}
            className="max-h-64 overflow-y-auto overscroll-contain"
          >
            {options.map((option, index) => {
              const selected = option.value === normalizedValue;
              const active = index === activeIndex;
              return (
                <button
                  key={option.value || "empty"}
                  id={`${listboxId}-opt-${index}`}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  data-opt-index={index}
                  onPointerEnter={() => {
                    setActiveIndex(index);
                    setMode("list");
                  }}
                  onClick={() => selectTime(option.value)}
                  className={clsx(
                    "flex w-full min-h-11 items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-sm transition-colors sm:min-h-9",
                    "focus:outline-none",
                    active ? "bg-surface-2 text-text" : "text-text hover:bg-surface-2",
                  )}
                >
                  <span className={clsx("min-w-0 flex-1 truncate", option.value && "num")}>
                    {option.label}
                  </span>
                  {selected && (
                    <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Popover>
    </>
  );
}

export default TimePicker;
