"use client";

import { format } from "date-fns";
import { MapPin } from "lucide-react";
import { ModuleBadge } from "@/components/ui";
import type { OpenClass } from "./ClassDetailsSheet";
import type { CalendarItem } from "@/lib/calendarItems";
import type { Module } from "@/lib/types";

export interface ClassRowProps {
  item: CalendarItem;
  module: Module | null;
  onOpenClass: OpenClass;
}

/** Clickable row for a class slot, used in the month day panel and agenda. */
export function ClassRow({ item, module, onOpenClass }: ClassRowProps) {
  const slot = item.slot;
  if (!slot) return null;
  return (
    <button
      type="button"
      onClick={() => onOpenClass(slot, item.start)}
      className="flex w-full items-start gap-2 px-2 py-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 sm:gap-3 sm:px-3"
    >
      <span className="block w-11 shrink-0 pt-0.5 text-right">
        <span className="num block text-xs font-medium text-text">
          {format(item.start, "HH:mm")}
        </span>
        <span className="num block text-[11px] leading-snug text-text-faint">
          {format(item.end ?? item.start, "HH:mm")}
        </span>
      </span>
      <span className="block min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          {module && <ModuleBadge module={module} />}
          <span className="text-sm font-medium text-text">{slot.lessonType}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-xs text-text-muted">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{slot.venue || "Venue TBC"}</span>
        </span>
      </span>
    </button>
  );
}
