"use client";

import { useMemo } from "react";
import Link from "next/link";
import { format } from "date-fns";
import clsx from "clsx";
import { CalendarClock, Coffee, MapPin } from "lucide-react";
import type { OpenClass } from "@/components/calendar/ClassDetailsSheet";
import { Badge, Card, ModuleBadge } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";
import { buildCalendarItems, type CalendarItem } from "@/lib/calendarItems";
import { startOfDay } from "@/lib/dates";
import { SectionEmpty } from "./SectionEmpty";

export function ClassesCard({ onOpenClass }: { onOpenClass: OpenClass }) {
  const { slots, semester, moduleById, now } = useSemester();

  const classes = useMemo<CalendarItem[]>(() => {
    const day = startOfDay(now);
    return buildCalendarItems({
      tasks: [],
      slots,
      semester,
      from: day,
      to: day,
    }).filter((item) => item.kind === "class");
  }, [now, semester, slots]);

  const nextIndex = classes.findIndex((item) => item.start.getTime() > now.getTime());

  return (
    <section className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <CalendarClock className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
          <h2 className="label-mono truncate">Today&apos;s classes</h2>
          {classes.length > 0 && (
            <span className="num shrink-0 text-xs text-text-muted">
              · {classes.length}
            </span>
          )}
        </div>
        <Link
          href="/schedule?view=timetable"
          className="pressable inline-flex min-h-11 shrink-0 items-center rounded-full px-2.5 text-[13px] font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          Timetable
        </Link>
      </div>

      <Card bare className="overflow-hidden">
        {classes.length === 0 ? (
          <SectionEmpty
            icon={Coffee}
            title="No classes today 🎉"
            description="Enjoy the free day :)"
          />
        ) : (
          <ol className="flex flex-col divide-hairline">
            {classes.map((item, index) => {
              const slot = item.slot;
              if (!slot) return null;
              const mod = moduleById(item.moduleId);
              const end = item.end ?? item.start;
              const isCurrent = now.getTime() >= item.start.getTime() && now.getTime() < end.getTime();
              const isNext = nextIndex === index;

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onOpenClass(slot, item.start)}
                    className={clsx(
                      "relative flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 sm:px-5",
                      isCurrent && "bg-accent-soft/70",
                    )}
                  >
                    <span className="flex w-11 shrink-0 flex-col items-end pt-0.5 text-right">
                      <span
                        className={clsx(
                          "num text-sm font-medium",
                          isCurrent ? "text-accent" : "text-text",
                        )}
                      >
                        {format(item.start, "HH:mm")}
                      </span>
                      <span className="num text-[11px] leading-snug text-text-faint">
                        {format(end, "HH:mm")}
                      </span>
                    </span>

                    <span
                      className={clsx(
                        "w-px shrink-0 self-stretch rounded-full",
                        isCurrent ? "bg-accent/60" : "bg-hairline",
                      )}
                      aria-hidden="true"
                    />

                    <span className="block min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {mod && <ModuleBadge module={mod} />}
                        {isCurrent && <Badge tone="accent">Now</Badge>}
                        {!isCurrent && isNext && <Badge tone="neutral">Next</Badge>}
                      </span>
                      <span className="mt-1.5 block text-sm font-medium leading-snug text-text">
                        {slot.lessonType}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-text-muted">
                        <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{slot.venue || "Venue TBC"}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </section>
  );
}

export default ClassesCard;
