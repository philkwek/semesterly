import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

export interface SectionEmptyProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  className?: string;
}

/** Compact, friendly empty state used inside dashboard cards. */
export function SectionEmpty({ icon: Icon, title, description, className }: SectionEmptyProps) {
  return (
    <div
      className={clsx(
        "flex w-full flex-col items-center justify-center px-4 py-6 text-center",
        className,
      )}
    >
      {Icon && (
        <span
          className="mb-2 flex h-9 w-9 items-center justify-center rounded-[10px] bg-surface-2 ring-1 ring-hairline text-text-faint"
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" strokeWidth={1.75} />
        </span>
      )}
      <p className="font-display text-sm text-text">{title}</p>
      {description && (
        <p className="mt-0.5 max-w-xs text-xs leading-relaxed text-text-muted">{description}</p>
      )}
    </div>
  );
}

export default SectionEmpty;
