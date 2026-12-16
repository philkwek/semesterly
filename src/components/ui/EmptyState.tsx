import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={clsx(
        "flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center sm:py-20",
        className,
      )}
    >
      {Icon && (
        <div
          className="surface-card mb-5 flex h-12 w-12 items-center justify-center rounded-[14px] text-text-muted"
          aria-hidden="true"
        >
          <Icon className="h-5 w-5" strokeWidth={1.75} />
        </div>
      )}
      <h2 className="font-display text-[17px] text-text">{title}</h2>
      {description && (
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-text-muted">{description}</p>
      )}
      {action && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div>
      )}
    </div>
  );
}

export default EmptyState;
