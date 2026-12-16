"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { SPRING_DEFAULT } from "@/lib/motion";

export interface ProgressRingProps {
  /** Progress from 0 to 1 (values outside are clamped). */
  value: number;
  /** Outer diameter in px. */
  size?: number;
  /** Stroke width in px. */
  strokeWidth?: number;
  className?: string;
  /** Colour of the progress arc (CSS colour). Defaults to the accent token. */
  color?: string;
  /** Colour of the track (CSS colour). Defaults to the border token. */
  trackColor?: string;
  /** Content rendered in the centre of the ring. */
  children?: React.ReactNode;
  ariaLabel?: string;
}

export function ProgressRing({
  value,
  size = 36,
  strokeWidth = 3,
  className,
  color = "var(--accent)",
  trackColor = "var(--border)",
  children,
  ariaLabel,
}: ProgressRingProps) {
  const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const radius = Math.max(0, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);
  const center = size / 2;
  const percent = Math.round(clamped * 100);
  const hasChildren = Boolean(children);

  return (
    <span
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={clsx("relative inline-flex shrink-0 items-center justify-center", className)}
      style={hasChildren ? { width: size, height: size } : undefined}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={false}
          animate={{ strokeDashoffset: dashOffset }}
          transition={SPRING_DEFAULT}
        />
      </svg>
      {hasChildren && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {children}
        </span>
      )}
    </span>
  );
}

export default ProgressRing;
