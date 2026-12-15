"use client";

import type { ReactNode } from "react";
import clsx from "clsx";
import { Info, type LucideIcon } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui";

export interface SettingsSectionProps {
  id: string;
  title: string;
  description?: string;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}

/** Anchor-addressable settings card: `<Card>` with a heading and scroll margin. */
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
      <Card>
        <CardHeader className="mb-4">
          <div className="flex min-w-0 items-start gap-3">
            {Icon && (
              <span
                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-text-muted"
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" strokeWidth={1.9} />
              </span>
            )}
            <div className="min-w-0">
              <CardTitle
                as="h2"
                id={`${id}-title`}
                className="text-[15px] leading-snug"
              >
                {title}
              </CardTitle>
              {description && <CardDescription>{description}</CardDescription>}
            </div>
          </div>
        </CardHeader>
        {children}
      </Card>
    </section>
  );
}

export type NoticeTone = "info" | "success" | "warning" | "danger";

const NOTICE_TONES: Record<NoticeTone, string> = {
  info: "border-accent/20 bg-accent-soft text-accent",
  success: "border-success/25 bg-success-soft text-success",
  warning: "border-warning/25 bg-warning-soft text-warning",
  danger: "border-danger/25 bg-danger-soft text-danger",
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
        "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed",
        NOTICE_TONES[tone],
        className,
      )}
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
