"use client";

import { format } from "date-fns";
import { MapPin } from "lucide-react";
import { ModuleBadge } from "@/components/ui";
import type { CalendarItem } from "@/lib/calendarItems";
import type { Module } from "@/lib/types";

export interface ClassRowProps {
  item: CalendarItem;
  module: Module | null;
}

/** Read-only row for a class slot, used in the month day panel and agenda. */
export function ClassRow({ item, module }: ClassRowProps) {
  const slot = item.slot;
  if (!slot) return null;
  return (
    <div className="flex items-start gap-2 px-2 py-2.5 sm:gap-3 sm:px-3">
      <div className="w-11 shrink-0 pt-0.5 text-right">
        <p className="text-xs font-semibold tabular-nums text-text">
          {format(item.start, "HH:mm")}
        </p>
        <p className="text-[11px] tabular-nums leading-snug text-text-faint">
          {format(item.end ?? item.start, "HH:mm")}
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {module && <ModuleBadge module={module} />}
          <span className="text-sm font-medium text-text">{slot.lessonType}</span>
        </div>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-text-muted">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{slot.venue || "Venue TBC"}</span>
        </p>
      </div>
    </div>
  );
}
