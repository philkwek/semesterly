"use client";

import { useId } from "react";
import clsx from "clsx";
import type { LucideIcon } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { SPRING_DEFAULT } from "@/lib/motion";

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
 * iOS segmented control with a gliding spring thumb.
 */
export function Tabs<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  className,
}: TabsProps<T>) {
  const groupId = useId();
  const thumbId = `tabs-thumb-${groupId}`;

  return (
    <LayoutGroup id={groupId}>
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
                "relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] font-medium transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                size === "sm" ? "h-8 px-2.5 text-xs" : "h-10 px-2 text-[13px] sm:h-9 sm:px-3",
                active ? "text-text" : "text-text-muted hover:text-text",
              )}
            >
              {active && (
                <motion.span
                  layoutId={thumbId}
                  transition={SPRING_DEFAULT}
                  className="pointer-events-none absolute inset-0 rounded-[8px] bg-surface shadow-[0_0_0_0.5px_var(--hairline),0_2px_6px_oklch(0%_0_0/0.08)]"
                  aria-hidden="true"
                />
              )}
              {Icon && (
                <Icon
                  className={clsx(
                    "relative z-10 h-3.5 w-3.5 shrink-0",
                    size === "md" && "hidden sm:block",
                  )}
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 leading-none">{option.label}</span>
              {typeof option.count === "number" && (
                <span
                  className={clsx(
                    "num relative z-10 ml-0.5 text-[11px] font-medium leading-none",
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
    </LayoutGroup>
  );
}

export default Tabs;
