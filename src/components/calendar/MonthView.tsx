"use client";

import { Fragment, useMemo } from "react";
import { format } from "date-fns";
import clsx from "clsx";
import { CalendarPlus, Plus } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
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
  startOfISOWeek,
  toISODate,
} from "@/lib/dates";
import type { Module, Task } from "@/lib/types";
import { ClassRow } from "./CalendarItemRows";

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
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
  const { openQuickAdd } = useQuickAdd();

  const year = selectedDate.getFullYear();
  const month = selectedDate.getMonth();

  const { gridStart, gridEnd, weekCount } = useMemo(() => {
    const firstOfMonth = new Date(year, month, 1);
    const lastOfMonth = new Date(year, month + 1, 0);
    const start = startOfISOWeek(firstOfMonth);
    const end = addDays(startOfISOWeek(lastOfMonth), 6);
    const count = Math.round((calendarDayDiff(start, end) + 1) / 7);
    return { gridStart: start, gridEnd: end, weekCount: count };
  }, [month, year]);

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
        const academic = semester ? getAcademicWeek(semester, rowStart) : null;
        return {
          key: toISODate(rowStart),
          code: academic ? academicWeekCode(academic) : "",
          label: academic ? weekLabel(academic) : undefined,
          days,
        };
      }),
    [gridStart, semester, weekCount],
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
      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface">
        <div className="grid grid-cols-[1.4rem_repeat(7,minmax(0,1fr))] gap-px bg-border sm:grid-cols-[1.75rem_repeat(7,minmax(0,1fr))]">
          <div className="bg-surface" aria-hidden="true" />
          {WEEKDAY_HEADERS.map((label) => (
            <div
              key={label}
              className="bg-surface px-1 py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-text-faint sm:text-[11px]"
            >
              {label}
            </div>
          ))}

          {weeks.map((row) => (
            <Fragment key={row.key}>
              <div
                className="flex items-start justify-center bg-bg-subtle pb-1 pt-2 text-[10px] font-semibold leading-none text-text-faint"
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
                      "relative flex min-h-[5.5rem] min-w-0 flex-col gap-0.5 p-1 text-left align-top transition-colors sm:min-h-[7rem] sm:gap-1 sm:p-1.5",
                      "focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      inMonth
                        ? "bg-surface hover:bg-surface-2/60"
                        : "bg-bg-subtle hover:bg-surface-2/80",
                      isSelected &&
                        "bg-accent-soft/60 shadow-[inset_0_0_0_1.5px_var(--accent)] hover:bg-accent-soft/60",
                    )}
                  >
                    <span className="flex items-center">
                      <span
                        className={clsx(
                          "flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-semibold tabular-nums sm:h-6 sm:min-w-6 sm:text-xs",
                          isToday
                            ? "bg-accent text-accent-fg"
                            : inMonth
                              ? isSelected
                                ? "text-accent"
                                : "text-text"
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
                            "flex w-full min-w-0 items-center justify-center gap-1 rounded-md px-0.5 py-0.5 text-left text-[10px] leading-tight sm:justify-start sm:px-1 sm:text-[11px]",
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
                              c ? c.dot : item.kind === "class" ? "bg-text-faint" : "bg-accent",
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
                      <span className="px-0.5 text-[10px] font-medium leading-tight text-text-faint sm:px-1">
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
          <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-semibold tracking-tight text-text">
                  {calendarDayDiff(now, selectedDate) === 0
                    ? "Today"
                    : format(selectedDate, "EEEE")}
                </h2>
                {selectedWeekText && (
                  <Badge tone="neutral" className="hidden sm:inline-flex">
                    {selectedWeekText}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-text-muted">
                {format(selectedDate, "d MMMM yyyy")}
                {selectedWeekText ? ` · ${selectedWeekText}` : ""}
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => openQuickAdd({ due: selectedIso })}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              Add task
            </Button>
          </div>

          {panelItems.length === 0 ? (
            <SectionEmpty
              icon={CalendarPlus}
              title="Nothing on this day"
              description="Add a task to plan it."
              className="py-8"
            />
          ) : (
            <div className="flex flex-col px-1 py-1 sm:px-2">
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
            </div>
          )}
        </Card>
      </aside>
    </div>
  );
}

export default MonthView;
