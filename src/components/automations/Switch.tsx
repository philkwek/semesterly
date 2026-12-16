"use client";

import { useState } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { SPRING_TACTILE } from "@/lib/motion";

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Accessible label, e.g. "Enable automation". */
  ariaLabel?: string;
  id?: string;
  className?: string;
}

/**
 * iOS-physics pill toggle switch (role="switch"). Thumb stretches slightly on
 * pointer-down and snaps to the opposite side with tactile spring overshoot.
 */
export function Switch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  id,
  className,
}: SwitchProps) {
  const [pressed, setPressed] = useState(false);

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      onPointerDown={() => {
        if (!disabled) setPressed(true);
      }}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      className={clsx(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ease-[var(--ease-out)]",
        "after:absolute after:-inset-2.5 after:content-['']",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
        "disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "justify-end bg-accent" : "justify-start bg-border-strong",
        className,
      )}
    >
      <motion.span
        layout
        transition={SPRING_TACTILE}
        aria-hidden="true"
        className={clsx(
          "inline-block h-5 rounded-full bg-white shadow-sm",
          pressed ? "w-6" : "w-5",
        )}
      />
    </button>
  );
}

export default Switch;
