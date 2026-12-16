"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { motion } from "motion/react";
import { SPRING_TACTILE } from "@/lib/motion";
import type { ModuleColor } from "@/lib/types";
import { moduleColor } from "@/lib/colors";

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /**
   * Palette colour used when checked. Omit to follow the user's accent colour;
   * pass one only for a meaning-bearing colour (e.g. "red" for a destructive option).
   */
  color?: ModuleColor;
  size?: "sm" | "md";
  disabled?: boolean;
  /** Accessible label. */
  ariaLabel?: string;
  id?: string;
  className?: string;
  /** Stop click propagation (useful inside clickable rows). Default: true. */
  stopPropagation?: boolean;
}

/**
 * Round "task completion" checkbox with a spring-animated check mark.
 * Visual size stays compact while the hit area is expanded to ~44px.
 */
export function Checkbox({
  checked,
  onChange,
  color,
  size = "md",
  disabled = false,
  ariaLabel,
  id,
  className,
  stopPropagation = true,
}: CheckboxProps) {
  const checkedFill = color ? clsx(moduleColor(color).dot, "text-white") : "bg-accent text-accent-fg";

  return (
    <motion.button
      id={id}
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel ?? (checked ? "Mark as not done" : "Mark as done")}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.85 }}
      transition={SPRING_TACTILE}
      onClick={(e) => {
        if (stopPropagation) e.stopPropagation();
        onChange(!checked);
      }}
      className={clsx(
        "group relative inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color] duration-200 ease-[var(--ease-out)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        "disabled:cursor-not-allowed disabled:opacity-50",
        // Expand tap area without changing layout.
        "after:absolute after:-inset-2.5 after:content-['']",
        size === "sm" ? "h-5 w-5" : "h-6 w-6",
        checked
          ? clsx(checkedFill, "border-transparent")
          : "border-border-strong bg-transparent text-transparent hover:border-text-muted",
        className,
      )}
    >
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{
          scale: checked ? 1 : 0.45,
          opacity: checked ? 1 : 0,
        }}
        transition={SPRING_TACTILE}
        className="inline-flex items-center justify-center"
      >
        <Check
          aria-hidden="true"
          strokeWidth={3.25}
          className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"}
        />
      </motion.span>
    </motion.button>
  );
}

export default Checkbox;
