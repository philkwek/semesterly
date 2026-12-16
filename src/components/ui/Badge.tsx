import clsx from "clsx";
import type { Module, ModuleColor } from "@/lib/types";
import { moduleColor } from "@/lib/colors";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-surface-2 text-text-muted ring-1 ring-hairline",
  accent: "bg-accent-soft text-accent",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Optional leading dot in a custom colour. */
  dotClassName?: string;
}

export function Badge({ tone = "neutral", dotClassName, className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium leading-4",
        TONE_CLASSES[tone],
        className,
      )}
      {...rest}
    >
      {dotClassName && <span className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", dotClassName)} aria-hidden="true" />}
      {children}
    </span>
  );
}

export interface ModuleBadgeProps {
  module: Pick<Module, "code" | "color"> & { name?: string };
  className?: string;
  /** Show the module name after the code. */
  showName?: boolean;
}

export function ModuleBadge({ module, className, showName }: ModuleBadgeProps) {
  const c = moduleColor(module.color as ModuleColor);
  return (
    <span
      className={clsx(
        "inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium leading-4",
        c.soft,
        c.text,
        className,
      )}
    >
      <span className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", c.dot)} aria-hidden="true" />
      <span className="truncate font-mono tracking-[-0.01em]">{module.code}</span>
      {showName && module.name && (
        <span className="truncate font-sans font-normal opacity-80">{module.name}</span>
      )}
    </span>
  );
}
