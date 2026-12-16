"use client";

import { format } from "date-fns";
import { Badge, PageHeader } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";

export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function TodayHeader() {
  const { now, weekLabel, semester } = useSemester();
  const dateLabel = format(now, "EEEE, d MMMM");
  const subtitle = weekLabel ? `${dateLabel} · ${weekLabel}` : dateLabel;

  return (
    <PageHeader
      title={greetingFor(now)}
      subtitle={subtitle}
      actions={
        semester?.name ? (
          <Badge tone="neutral" className="max-w-[calc(100vw-2rem)] sm:max-w-none">
            <span className="truncate">{semester.name}</span>
          </Badge>
        ) : undefined
      }
    />
  );
}

export default TodayHeader;
