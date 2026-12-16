"use client";

import { useState } from "react";
import clsx from "clsx";
import { Minus, Plus } from "lucide-react";
import { FIELD_BASE } from "./Input";

export interface NumberInputProps {
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  id?: string;
  placeholder?: string;
  suffix?: string;
  disabled?: boolean;
  invalid?: boolean;
  ariaLabel?: string;
  className?: string;
  allowDecimal?: boolean;
}

function formatNumber(value: number | null): string {
  if (value === null) return "";
  return String(value);
}

function decimalPlaces(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const text = String(value);
  if (text.includes("e")) return 2;
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

function roundTo(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Themed numeric stepper (replaces native number inputs). Keeps a local draft
 * string while typing and commits/clamps on blur or Enter.
 */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  id,
  placeholder,
  suffix,
  disabled = false,
  invalid = false,
  ariaLabel,
  className,
  allowDecimal = false,
}: NumberInputProps) {
  const [draft, setDraft] = useState(() => formatNumber(value));
  const [syncedValue, setSyncedValue] = useState(value);

  // Resync the draft when the value changes from outside.
  if (syncedValue !== value) {
    setSyncedValue(value);
    setDraft(formatNumber(value));
  }

  function clamp(next: number): number {
    let result = next;
    if (min !== undefined) result = Math.max(min, result);
    if (max !== undefined) result = Math.min(max, result);
    return result;
  }

  function commit() {
    const raw = draft.trim();
    if (
      raw === "" ||
      raw === "-" ||
      raw === "." ||
      raw === "-." ||
      raw === "," ||
      raw === "-," ||
      raw === "+"
    ) {
      if (draft !== "") setDraft("");
      if (value !== null) onChange(null);
      return;
    }
    const parsed = Number(raw.replace(",", "."));
    if (!Number.isFinite(parsed)) {
      setDraft(formatNumber(value));
      return;
    }
    let next = allowDecimal ? Number(parsed.toFixed(10)) : Math.round(parsed);
    next = clamp(next);
    setDraft(formatNumber(next));
    if (next !== value) onChange(next);
  }

  function currentBase(): number {
    const raw = draft.trim();
    if (raw !== "") {
      const parsed = Number(raw.replace(",", "."));
      if (Number.isFinite(parsed)) {
        const base = allowDecimal ? parsed : Math.round(parsed);
        return clamp(base);
      }
    }
    return value ?? 0;
  }

  function stepBy(direction: 1 | -1) {
    if (disabled) return;
    const base = currentBase();
    const places = Math.max(decimalPlaces(step), decimalPlaces(base));
    const stepped = roundTo(base + direction * step, places);
    const next = clamp(allowDecimal ? stepped : Math.round(stepped));
    setDraft(formatNumber(next));
    if (next !== value) onChange(next);
  }

  const atMin = value !== null && min !== undefined && value <= min;
  const atMax = value !== null && max !== undefined && value >= max;

  const buttonClass = clsx(
    "flex h-11 w-11 shrink-0 items-center justify-center text-text-muted transition-colors",
    "hover:bg-surface-2 hover:text-text active:bg-surface-2",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50",
    "disabled:pointer-events-none disabled:opacity-30",
  );

  return (
    <div
      aria-invalid={invalid || undefined}
      className={clsx(
        FIELD_BASE,
        "flex h-11 items-stretch overflow-hidden p-0",
        "focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15",
        "aria-[invalid=true]:border-danger aria-[invalid=true]:focus-within:ring-danger/20",
        disabled && "opacity-50",
        className,
      )}
    >
      <button
        type="button"
        aria-label="Decrease"
        disabled={disabled || atMin}
        onClick={() => stepBy(-1)}
        className={buttonClass}
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>

      <input
        id={id}
        type="text"
        inputMode={allowDecimal ? "decimal" : "numeric"}
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          const raw = event.target.value;
          const pattern = allowDecimal ? /^-?\d*[.,]?\d*$/ : /^-?\d*$/;
          if (raw !== "" && !pattern.test(raw)) return;
          setDraft(raw);
          // Report valid in-range values while typing so dependent UI (e.g. an
          // Add button) updates live; clamping still happens on blur/Enter.
          const parsed = raw === "" ? null : Number(raw.replace(",", "."));
          const live =
            parsed === null ||
            (Number.isFinite(parsed) &&
              (allowDecimal || Number.isInteger(parsed)) &&
              (min === undefined || parsed >= min) &&
              (max === undefined || parsed <= max));
          if (live && parsed !== value) {
            setSyncedValue(parsed);
            onChange(parsed);
          }
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            stepBy(1);
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            stepBy(-1);
          }
        }}
        className="min-w-0 flex-1 bg-transparent px-2 text-center text-base text-text placeholder:text-text-faint focus:outline-none disabled:cursor-not-allowed sm:text-sm"
      />

      {suffix && (
        <span className="flex shrink-0 select-none items-center pr-1 text-xs text-text-muted">
          {suffix}
        </span>
      )}

      <button
        type="button"
        aria-label="Increase"
        disabled={disabled || atMax}
        onClick={() => stepBy(1)}
        className={buttonClass}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export default NumberInput;
