"use client";

import { Fragment, useMemo } from "react";
import { format } from "date-fns";
import clsx from "clsx";
import { CalendarPlus, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Badge, Button, Card } from "@/components/ui";
import { useData } from "@/data/provider";
import { SPRING_SNAPPY } from "@/lib/motion";
import { useQuickAdd } from "@/components/shell/QuickAddContext";
import { TaskRow } from "@/components/tasks";
import { SectionEmpty } from "@/components/today/SectionEmpty";
import { useSemester } from "@/hooks/useSemester";
import { getAcademicWeek, weekLabel } from "@/lib/academic";
import {
  academicWeekCode,
  buildCalendarItems,
  itemsByDay,
  type CalendarItem,
} from "@/lib/calendarItems";
import { moduleColor } from "@/lib/colors";
import {
  addDays,
  calendarDayDiff,
  startOfWeek,
  toISODate,
} from "@/lib/dates";
import type { Module, Task } from "@/lib/types";
import { ClassRow } from "./CalendarItemRows";

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MAX_CHIPS = 3;

function sortPanelItems(items: CalendarItem[]): CalendarItem[] {
  return [...items].sort((a, b) => {
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    const diff = a.start.getTime() - b.start.getTime();
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
}

export interface MonthViewProps {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  showClasses: boolean;
  onOpenTask: (task: Task) => void;
}

export function MonthView({ selectedDate, onSelectDate, showClasses, onOpenTask }: MonthViewProps) {
  const { tasks, slots, semester, moduleById, now } = useSemester();
  const { settings } = useData();
  const { openQuickAdd } = useQuickAdd();
  const weekStartsOn = settings.weekStartsOn;

  const year = selectedDate.getFullYear();
  const month = selectedDate.getMonth();

  const weekdayHeaders = useMemo(
    () =>
      weekStartsOn === "sunday"
        ? WEEKDAY_HEADERS
        : [...WEEKDAY_HEADERS.slice(1), WEEKDAY_HEADERS[0]],
    [weekStartsOn],
  );

  const { gridStart, gridEnd, weekCount } = useMemo(() => {
    const firstOfMonth = new Date(year, month, 1);
    const lastOfMonth = new Date(year, month + 1, 0);
    const start = startOfWeek(firstOfMonth, weekStartsOn);
    const end = addDays(startOfWeek(lastOfMonth, weekStartsOn), 6);
    const count = Math.round((calendarDayDiff(start, end) + 1) / 7);
    return { gridStart: start, gridEnd: end, weekCount: count };
  }, [month, weekStartsOn, year]);

  const allItems = useMemo(
    () => buildCalendarItems({ tasks, slots, semester, from: gridStart, to: gridEnd }),
    [gridEnd, gridStart, semester, slots, tasks],
  );

  const allByDay = useMemo(() => itemsByDay(allItems), [allItems]);
  const gridByDay = useMemo(
    () =>
      itemsByDay(showClasses ? allItems : allItems.filter((item) => item.kind !== "class")),
    [allItems, showClasses],
  );

  const weeks = useMemo(
    () =>
      Array.from({ length: weekCount }, (_, rowIndex) => {
        const rowStart = addDays(gridStart, rowIndex * 7);
        const days = Array.from({ length: 7 }, (_, dayIndex) => addDays(rowStart, dayIndex));
        // In a Sunday-first grid the row spans two ISO weeks; label it by its Monday.
        const academicAnchor =
          weekStartsOn === "sunday" ? addDays(rowStart, 1) : rowStart;
        const academic = semester ? getAcademicWeek(semester, academicAnchor) : null;
        return {
          key: toISODate(rowStart),
          code: academic ? academicWeekCode(academic) : "",
          label: academic ? weekLabel(academic) : undefined,
          days,
        };
      }),
    [gridStart, semester, weekCount, weekStartsOn],
  );

  const selectedIso = toISODate(selectedDate);
  const panelItems = sortPanelItems(allByDay.get(selectedIso) ?? []);
  const selectedAcademic = semester ? getAcademicWeek(semester, selectedDate) : null;
  const selectedWeekText =
    selectedAcademic && selectedAcademic.kind !== "before" && selectedAcademic.kind !== "after"
      ? weekLabel(selectedAcademic)
      : null;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start">
      {/* ---------- Month grid ---------- */}
      <div className="surface-card min-w-0 overflow-hidden">
        <div className="grid grid-cols-[1.4rem_repeat(7,minmax(0,1fr))] gap-[0.5px] bg-hairline sm:grid-cols-[1.75rem_repeat(7,minmax(0,1fr))]">
          <div className="bg-surface" aria-hidden="true" />
          {weekdayHeaders.map((label) => (
            <div
              key={label}
              className="label-mono bg-surface px-1 py-2 text-center"
            >
              {label}
            </div>
          ))}

          {weeks.map((row) => (
            <Fragment key={row.key}>
              <div
                className="num flex items-start justify-center bg-bg-subtle pb-1 pt-2 text-[10px] font-medium leading-none text-text-faint"
                title={row.label}
                aria-label={row.label}
              >
                {row.code}
              </div>

              {row.days.map((day) => {
                const iso = toISODate(day);
                const inMonth = day.getMonth() === month && day.getFullYear() === year;
                const isToday = calendarDayDiff(now, day) === 0;
                const isSelected = iso === selectedIso;
                const dayItems = gridByDay.get(iso) ?? [];
                const visible = dayItems.slice(0, MAX_CHIPS);
                const extra = dayItems.length - visible.length;
                const itemCount = dayItems.length;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      onSelectDate(day);
                    }}
                    aria-pressed={isSelected}
                    aria-current={isToday ? "date" : undefined}
                    aria-label={`${format(day, "EEEE d MMMM yyyy")}${
                      itemCount > 0 ? `, ${itemCount} ${itemCount === 1 ? "item" : "items"}` : ""
                    }`}
                    className={clsx(
                      "pressable relative flex min-h-[5.5rem] min-w-0 flex-col gap-0.5 p-1 text-left align-top sm:min-h-[7rem] sm:gap-1 sm:p-1.5",
                      "focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      inMonth
                        ? "bg-surface hover:bg-surface-2/60"
                        : "bg-bg-subtle hover:bg-surface-2/80",
                      isSelected && "bg-surface-2 hover:bg-surface-2",
                    )}
                  >
                    <span className="flex items-center">
                      <span
                        className={clsx(
                          "num flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-semibold sm:h-6 sm:min-w-6 sm:text-xs",
                          isToday
                            ? "bg-accent text-accent-fg"
                            : isSelected
                              ? "bg-ink text-ink-fg"
                              : inMonth
                                ? "text-text"
                                : "text-text-faint",
                        )}
                      >
                        {day.getDate()}
                      </span>
                    </span>

                    {visible.map((item) => {
                      const mod: Module | null = moduleById(item.moduleId);
                      const c = mod ? moduleColor(mod.color) : null;
                      return (
                        <span
                          key={item.id}
                          title={item.title}
                          className={clsx(
                            "flex w-full min-w-0 items-center justify-center gap-1 rounded-[8px] px-0.5 py-0.5 text-left text-[10px] leading-tight sm:justify-start sm:px-1 sm:text-[11px]",
                            c ? clsx(c.soft, c.text) : "bg-surface-2 text-text-muted",
                            item.done
                              ? "line-through opacity-45"
                              : !inMonth
                                ? "opacity-60"
                                : "",
                          )}
                        >
                          <span
                            className={clsx(
                              "h-1.5 w-1.5 shrink-0 rounded-full",
                              c ? c.dot : item.kind === "class" ? "bg-text-faint" : "bg-text-muted",
                            )}
                            aria-hidden="true"
                          />
                          <span className="hidden min-w-0 flex-1 truncate sm:inline">
                            {mod && item.title.startsWith(`${mod.code} `)
                              ? item.title.slice(mod.code.length + 1)
                              : item.title}
                          </span>
                        </span>
                      );
                    })}

                    {extra > 0 && (
                      <span className="num px-0.5 text-[10px] font-medium leading-tight text-text-faint sm:px-1">
                        +{extra} more
                      </span>
                    )}
                  </button>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>

      {/* ---------- Selected day panel ---------- */}
      <aside className="min-w-0 xl:sticky xl:top-6">
        <Card bare className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b-[0.5px] border-hairline px-4 py-3">
            <div className="min-w-0 flex-1 basis-auto">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="font-display text-[15px] text-text">
                  {calendarDayDiff(now, selectedDate) === 0
                    ? "Today"
                    : format(selectedDate, "EEEE")}
                </h2>
                {selectedWeekText && (
                  <Badge tone="neutral" className="num hidden sm:inline-flex">
                    {selectedWeekText}
                  </Badge>
                )}
              </div>
              <p className="num mt-0.5 text-xs text-text-muted">
                {format(selectedDate, "d MMMM yyyy")}
                {selectedWeekText ? ` · ${selectedWeekText}` : ""}
              </p>
            </div>
            <Button
              size="md"
              className="ml-auto shrink-0 px-4"
              onClick={() => openQuickAdd({ due: selectedIso })}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              Add task
            </Button>
          </div>

          <AnimatePresence initial={false} mode="wait">
            <motion.div
              key={selectedIso}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={SPRING_SNAPPY}
            >
              {panelItems.length === 0 ? (
                <SectionEmpty
                  icon={CalendarPlus}
                  title="Nothing on this day"
                  description="Add a task to plan it."
                  className="py-8"
                />
              ) : (
                <div className="divide-hairline flex flex-col">
                  <AnimatePresence initial={false}>
                    {panelItems.map((item) =>
                      item.kind === "task" && item.task ? (
                        <TaskRow
                          key={item.id}
                          task={item.task}
                          module={moduleById(item.moduleId)}
                          onOpen={onOpenTask}
                          compact
                        />
                      ) : (
                        <ClassRow
                          key={item.id}
                          item={item}
                          module={moduleById(item.moduleId)}
                        />
                      ),
                    )}
                  </AnimatePresence>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </Card>
      </aside>
    </div>
  );
}

export default MonthView;
