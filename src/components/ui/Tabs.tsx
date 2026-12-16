"use client";

import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

export interface TabOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: LucideIcon;
  /** Optional badge/count shown after the label. */
  count?: number;
}

export interface TabsProps<T extends string = string> {
  options: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Segmented control.
 */
export function Tabs<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  className,
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={clsx(
        "inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[11px] bg-surface-2 p-[3px]",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={clsx(
              "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] font-medium transition-[color,background-color,box-shadow] duration-200 ease-[var(--ease-out)]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              size === "sm" ? "h-8 px-2.5 text-xs" : "h-10 px-2 text-[13px] sm:h-9 sm:px-3",
              active
                ? "bg-surface text-text shadow-[0_0_0_0.5px_var(--hairline),0_2px_6px_oklch(0%_0_0/0.08)]"
                : "text-text-muted hover:text-text",
            )}
          >
            {Icon && (
              <Icon
                className={clsx(
                  "h-3.5 w-3.5 shrink-0",
                  size === "md" && "hidden sm:block",
                )}
                aria-hidden="true"
              />
            )}
            <span className="leading-none">{option.label}</span>
            {typeof option.count === "number" && (
              <span
                className={clsx(
                  "num ml-0.5 text-[11px] font-medium leading-none",
                  active ? "text-accent" : "text-text-faint",
                )}
              >
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default Tabs;
