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
  const pill = semester && weekLabel ? `${weekLabel} · ${semester.name}` : null;

  return (
    <PageHeader
      title={greetingFor(now)}
      subtitle={format(now, "EEEE, d MMMM")}
      actions={
        pill ? (
          <Badge tone="accent" className="max-w-[10.5rem] sm:max-w-none">
            <span className="truncate">{pill}</span>
          </Badge>
        ) : undefined
      }
    />
  );
}

export default TodayHeader;
