"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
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
  const listRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; width: number } | null>(null);

  // Measure the active tab relative to the tablist so the thumb stays anchored
  // even when an ancestor (e.g. a dialog) shifts or resizes mid-transition.
  const measure = useCallback(() => {
    const listEl = listRef.current;
    if (!listEl) return;
    const activeEl = listEl.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!activeEl) return;
    const x = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    setThumb((previous) =>
      previous && previous.x === x && previous.width === width ? previous : { x, width },
    );
  }, []);

  useLayoutEffect(() => {
    measure();
    const listEl = listRef.current;
    if (!listEl) return;

    const activeEl = listEl.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(listEl);
    if (activeEl) observer.observe(activeEl);
    return () => observer.disconnect();
  }, [measure, options, size, value]);

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className={clsx(
        "relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto [scrollbar-width:none] rounded-[11px] bg-track p-[3px]",
        className,
      )}
    >
      {thumb && (
        <motion.span
          initial={false}
          animate={{ x: thumb.x, width: thumb.width }}
          transition={SPRING_DEFAULT}
          className="pointer-events-none absolute bottom-[3px] left-0 top-[3px] rounded-[8px] bg-surface shadow-[0_0_0_0.5px_var(--hairline),0_2px_6px_oklch(0%_0_0/0.08)]"
          aria-hidden="true"
        />
      )}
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
  );
}

export default Tabs;
