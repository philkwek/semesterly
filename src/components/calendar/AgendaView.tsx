"use client";

import { useMemo } from "react";
import { format } from "date-fns";
import clsx from "clsx";
import { CalendarDays, Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { Button, EmptyState } from "@/components/ui";
import { useQuickAdd } from "@/components/shell/QuickAddContext";
import { TaskRow } from "@/components/tasks";
import { useSemester } from "@/hooks/useSemester";
import { getAcademicWeek, weekLabel } from "@/lib/academic";
import {
  AGENDA_RANGE_DAYS,
  buildCalendarItems,
  itemsByDay,
  type CalendarItem,
} from "@/lib/calendarItems";
import { addDays, calendarDayDiff, startOfDay, toISODate } from "@/lib/dates";
import type { Task } from "@/lib/types";
import { ClassRow } from "./CalendarItemRows";

function dayHeading(date: Date, now: Date): string {
  const diff = calendarDayDiff(now, date);
  if (diff === 0) return `Today · ${format(date, "EEE d MMM")}`;
  if (diff === 1) return `Tomorrow · ${format(date, "EEE d MMM")}`;
  if (diff === -1) return `Yesterday · ${format(date, "EEE d MMM")}`;
  return format(date, date.getFullYear() === now.getFullYear() ? "EEE d MMM" : "EEE d MMM yyyy");
}

export interface AgendaViewProps {
  selectedDate: Date;
  onOpenTask: (task: Task) => void;
}

export function AgendaView({ selectedDate, onOpenTask }: AgendaViewProps) {
  const { tasks, slots, semester, moduleById, now } = useSemester();
  const { openQuickAdd } = useQuickAdd();

  const start = useMemo(() => startOfDay(selectedDate), [selectedDate]);
  const end = useMemo(() => addDays(start, AGENDA_RANGE_DAYS - 1), [start]);

  const items = useMemo(
    () => buildCalendarItems({ tasks, slots, semester, from: start, to: end }),
    [end, semester, slots, start, tasks],
  );

  const byDay = useMemo(() => itemsByDay(items), [items]);

  const days = useMemo(() => {
    const result: Array<{ date: Date; iso: string; items: CalendarItem[] }> = [];
    for (let index = 0; index < AGENDA_RANGE_DAYS; index += 1) {
      const date = addDays(start, index);
      const iso = toISODate(date);
      const dayItems = byDay.get(iso);
      if (!dayItems || dayItems.length === 0) continue;
      const sorted = [...dayItems].sort((a, b) => {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        const diff = a.start.getTime() - b.start.getTime();
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
      result.push({ date, iso, items: sorted });
    }
    return result;
  }, [byDay, start]);

  if (items.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="Nothing coming up"
        description={`No classes or deadlines in the 30 days from ${format(start, "d MMM yyyy")}.`}
        action={
          <Button
            size="md"
            onClick={() => openQuickAdd({ due: toISODate(start) })}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            Add task
          </Button>
        }
      />
    );
  }

  return (
    <div>
      {days.map(({ date, iso, items: dayItems }) => {
        const academic = semester ? getAcademicWeek(semester, date) : null;
        const weekText =
          academic && academic.kind !== "before" && academic.kind !== "after"
            ? weekLabel(academic)
            : null;
        return (
          <section key={iso} className="mb-6 last:mb-0">
            <div className="mb-2 flex items-center gap-1.5 px-1">
              <h2
                className={clsx(
                  "label-mono",
                  calendarDayDiff(now, date) === 0 && "text-accent",
                )}
              >
                {dayHeading(date, now)}
              </h2>
              {weekText && (
                <span className="num text-[11px] text-text-faint">· {weekText}</span>
              )}
              <span className="num ml-auto text-[11px] font-medium text-text-faint">
                {dayItems.length}
              </span>
            </div>
            <div className="surface-card divide-hairline overflow-hidden">
              <AnimatePresence initial={false}>
                {dayItems.map((item) =>
                  item.kind === "task" && item.task ? (
                    <TaskRow
                      key={item.id}
                      task={item.task}
                      module={moduleById(item.moduleId)}
                      onOpen={onOpenTask}
                    />
                  ) : (
                    <ClassRow key={item.id} item={item} module={moduleById(item.moduleId)} />
                  ),
                )}
              </AnimatePresence>
            </div>
          </section>
        );
      })}
    </div>
  );
}

export default AgendaView;
