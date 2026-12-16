"use client";

import type { ReactNode } from "react";
import clsx from "clsx";
import { Info, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui";

export interface SettingsSectionProps {
  id: string;
  title: string;
  description?: string;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}

/** Anchor-addressable settings group: heading above an inset grouped surface. */
export function SettingsSection({
  id,
  title,
  description,
  icon: Icon,
  children,
  className,
}: SettingsSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={clsx("scroll-mt-24 lg:scroll-mt-6", className)}
    >
      <div className="mb-2 flex items-start gap-2.5 px-1">
        {Icon && (
          <span
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-text-muted ring-1 ring-hairline"
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" strokeWidth={1.9} />
          </span>
        )}
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="font-display text-[17px] text-text">
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
              {description}
            </p>
          )}
        </div>
      </div>
      <Card bare className="divide-hairline overflow-hidden">
        {children}
      </Card>
    </section>
  );
}

export type NoticeTone = "info" | "success" | "warning" | "danger";

const NOTICE_TONES: Record<NoticeTone, string> = {
  info: "bg-surface-2 text-text-muted ring-1 ring-hairline",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

export interface NoticeProps {
  tone?: NoticeTone;
  className?: string;
  children: ReactNode;
}

/** Compact inline status/info banner. */
export function Notice({ tone = "info", className, children }: NoticeProps) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={clsx(
        "flex items-start gap-2 rounded-xl border-[0.5px] border-hairline px-3.5 py-2.5 text-[13px] leading-relaxed",
        NOTICE_TONES[tone],
        className,
      )}
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
