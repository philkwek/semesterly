"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { addMonths, format } from "date-fns";
import clsx from "clsx";
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Columns3,
  GraduationCap,
  LayoutGrid,
  List,
  Rows3,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button, PageHeader, Tabs } from "@/components/ui";
import { SPRING_SNAPPY } from "@/lib/motion";
import type { TabOption } from "@/components/ui";
import { TaskEditor } from "@/components/tasks";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { getAcademicWeek, weekLabel } from "@/lib/academic";
import {
  AGENDA_RANGE_DAYS,
  formatRangeHeading,
  stepDay,
  visibleWeekDays,
} from "@/lib/calendarItems";
import { loadScheduleViewPrefs, saveScheduleViewPrefs } from "@/lib/scheduleViewPrefs";
import type { ScheduleViewMode, TimetableOrientation } from "@/lib/scheduleViewPrefs";
import { addDays, parseISODate, startOfDay, toISODate } from "@/lib/dates";
import type { Task } from "@/lib/types";
import { AgendaView } from "./AgendaView";
import { CalendarSkeleton } from "./CalendarSkeleton";
import { ClassDetailsSheet, useClassSheet } from "./ClassDetailsSheet";
import { MonthView } from "./MonthView";
import { TimetableView } from "./TimetableView";
import { WeekView } from "./WeekView";
import { useMediaQuery } from "./calendarUtils";

export type { ScheduleViewMode } from "@/lib/scheduleViewPrefs";

const VIEW_TABS: TabOption<ScheduleViewMode>[] = [
  { value: "month", label: "Month", icon: CalendarDays },
  { value: "week", label: "Week", icon: CalendarRange },
  { value: "timetable", label: "Timetable", icon: LayoutGrid },
  { value: "agenda", label: "Agenda", icon: List },
];

// Slightly smaller on phones so the date controls fit beside the title.
const ICON_BUTTON =
  "pressable inline-flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-surface text-text-muted shadow-card transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50";

function parseViewParam(value: string | null): ScheduleViewMode | null {
  return value === "month" || value === "week" || value === "timetable" || value === "agenda"
    ? value
    : null;
}

function parseDateParam(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = startOfDay(parseISODate(value));
  if (Number.isNaN(parsed.getTime())) return null;
  return toISODate(parsed) === value ? parsed : null;
}

export function ScheduleView() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { ready, now, semester } = useSemester();
  const { settings } = useData();
  const isDesktop = useMediaQuery("(min-width: 640px)");

  const urlView = parseViewParam(searchParams.get("view"));
  const urlDate = parseDateParam(searchParams.get("date"));
  const [storedPrefs] = useState(() => loadScheduleViewPrefs());
  const [viewOverride, setViewOverride] = useState<ScheduleViewMode | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date>(
    () =>
      urlDate ??
      (storedPrefs?.date ? parseDateParam(storedPrefs.date) : null) ??
      startOfDay(new Date()),
  );
  const [showClasses, setShowClasses] = useState(() => storedPrefs?.showClasses ?? false);
  const [navDirection, setNavDirection] = useState<1 | -1 | 0>(0);
  const [navCounter, setNavCounter] = useState(0);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [orientationOverride, setOrientationOverride] = useState<TimetableOrientation | null>(
    () => storedPrefs?.timetableOrientation ?? null,
  );
  const [thisWeekOnly, setThisWeekOnly] = useState(false);

  const timetableOrientation: TimetableOrientation =
    orientationOverride ?? (isDesktop ? "horizontal" : "vertical");

  // Default: month on desktop, agenda on mobile first load.
  const view: ScheduleViewMode =
    viewOverride ?? urlView ?? storedPrefs?.view ?? (isDesktop ? "month" : "agenda");

  const commit = useCallback(
    (
      nextView: ScheduleViewMode,
      nextDate: Date,
      nextShowClasses: boolean,
      nextTimetableOrientation: TimetableOrientation,
    ) => {
      const params = new URLSearchParams();
      params.set("view", nextView);
      params.set("date", toISODate(nextDate));
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      saveScheduleViewPrefs({
        view: nextView,
        showClasses: nextShowClasses,
        date: toISODate(nextDate),
        timetableOrientation: nextTimetableOrientation,
      });
    },
    [pathname, router],
  );

  const goToDate = useCallback(
    (date: Date) => {
      const next = startOfDay(date);
      setSelectedDate(next);
      commit(view, next, showClasses, timetableOrientation);
    },
    [commit, showClasses, timetableOrientation, view],
  );

  const handleViewChange = useCallback(
    (next: ScheduleViewMode) => {
      setNavDirection(0);
      setViewOverride(next);
      commit(next, selectedDate, showClasses, timetableOrientation);
    },
    [commit, selectedDate, showClasses, timetableOrientation],
  );

  const handleToggleClasses = useCallback(() => {
    setShowClasses((current) => {
      const next = !current;
      saveScheduleViewPrefs({
        view,
        showClasses: next,
        date: toISODate(selectedDate),
        timetableOrientation,
      });
      return next;
    });
  }, [selectedDate, timetableOrientation, view]);

  const handleToggleOrientation = useCallback(() => {
    const next: TimetableOrientation =
      timetableOrientation === "horizontal" ? "vertical" : "horizontal";
    setOrientationOverride(next);
    saveScheduleViewPrefs({
      view,
      showClasses,
      date: toISODate(selectedDate),
      timetableOrientation: next,
    });
  }, [selectedDate, showClasses, timetableOrientation, view]);

  const weekDays = useMemo(
    () =>
      visibleWeekDays(selectedDate, !isDesktop, settings.showWeekends, settings.weekStartsOn),
    [isDesktop, selectedDate, settings.showWeekends, settings.weekStartsOn],
  );

  const { openClass, sheetProps } = useClassSheet();

  const openTask = useCallback((task: Task) => {
    setEditingTask(task);
    setEditorOpen(true);
  }, []);

  const closeEditor = useCallback(() => {
    setEditorOpen(false);
    setEditingTask(null);
  }, []);

  if (!ready) {
    return <CalendarSkeleton />;
  }

  const navigate = (direction: 1 | -1) => {
    setNavDirection(direction);
    setNavCounter((c) => c + 1);
    if (view === "month") {
      goToDate(addMonths(selectedDate, direction));
      return;
    }
    if (view === "week") {
      if (isDesktop) {
        goToDate(addDays(selectedDate, direction * 7));
      } else {
        const nextAnchor =
          direction > 0
            ? stepDay(weekDays[weekDays.length - 1], 1, settings.showWeekends)
            : stepDay(weekDays[0], -1, settings.showWeekends);
        goToDate(nextAnchor);
      }
      return;
    }
    goToDate(addDays(selectedDate, direction * AGENDA_RANGE_DAYS));
  };

  let title: string;
  let subtitle: string | undefined;

  const currentAcademicWeek = semester ? getAcademicWeek(semester, now) : null;
  const currentTeachingWeek =
    currentAcademicWeek?.kind === "teaching" ? currentAcademicWeek.week : null;

  if (view === "month") {
    title = format(selectedDate, "MMMM yyyy");
    subtitle = semester?.name;
  } else if (view === "week") {
    const range = formatRangeHeading(weekDays[0], weekDays[weekDays.length - 1]);
    const academic = semester ? getAcademicWeek(semester, weekDays[0]) : null;
    const weekText =
      academic && academic.kind !== "before" && academic.kind !== "after"
        ? weekLabel(academic)
        : null;
    title = range;
    subtitle = [weekText, semester?.name].filter(Boolean).join(" · ") || undefined;
  } else if (view === "timetable") {
    const weekText =
      currentAcademicWeek &&
      currentAcademicWeek.kind !== "before" &&
      currentAcademicWeek.kind !== "after"
        ? weekLabel(currentAcademicWeek)
        : null;
    title = "Timetable";
    subtitle = [weekText, semester?.name].filter(Boolean).join(" · ") || undefined;
  } else {
    title = "Agenda";
    subtitle = `Next 30 days until ${format(addDays(selectedDate, AGENDA_RANGE_DAYS - 1), "d MMM")}`;
  }

  const prevLabel =
    view === "month"
      ? "Previous month"
      : view === "week"
        ? "Previous week"
        : "Previous 30 days";
  const nextLabel =
    view === "month" ? "Next month" : view === "week" ? "Next week" : "Next 30 days";

  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        inlineActions
        titleClassName="text-[20px] text-balance min-[400px]:text-[24px]"
        actions={
          view === "timetable" ? undefined : (
            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label={prevLabel}
                className={ICON_BUTTON}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <Button
                variant="secondary"
                size="sm"
                className="px-3 text-sm sm:h-11 sm:px-4 sm:text-[15px]"
                onClick={() => {
                  setNavDirection(0);
                  setNavCounter((c) => c + 1);
                  goToDate(now);
                }}
              >
                Today
              </Button>
              <button
                type="button"
                onClick={() => navigate(1)}
                aria-label={nextLabel}
                className={ICON_BUTTON}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Tabs<ScheduleViewMode>
          options={VIEW_TABS}
          value={view}
          onChange={handleViewChange}
          ariaLabel="Schedule view"
          size="sm"
        />
        <div className="relative flex flex-wrap items-center gap-2">
          <AnimatePresence mode="popLayout">
            {view === "month" && (
              <motion.button
                key="show-classes"
                type="button"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={SPRING_SNAPPY}
                aria-pressed={showClasses}
                onClick={handleToggleClasses}
                className={clsx(
                  "pressable inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  showClasses
                    ? "bg-ink text-ink-fg"
                    : "bg-surface text-text-muted shadow-card hover:bg-surface-2 hover:text-text",
                )}
              >
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                Show classes
              </motion.button>
            )}
            {view === "timetable" && currentTeachingWeek !== null && (
              <motion.button
                key="this-week-only"
                type="button"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={SPRING_SNAPPY}
                aria-pressed={thisWeekOnly}
                onClick={() => setThisWeekOnly((current) => !current)}
                className={clsx(
                  "pressable inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  thisWeekOnly
                    ? "bg-ink text-ink-fg"
                    : "bg-surface text-text-muted shadow-card hover:bg-surface-2 hover:text-text",
                )}
              >
                Week {currentTeachingWeek} only
              </motion.button>
            )}
            {view === "timetable" && (
              <motion.button
                key="orientation-toggle"
                type="button"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={SPRING_SNAPPY}
                onClick={handleToggleOrientation}
                aria-label={
                  timetableOrientation === "horizontal"
                    ? "Switch to vertical layout"
                    : "Switch to horizontal layout"
                }
                className="pressable inline-flex h-11 items-center gap-1.5 rounded-full bg-surface px-4 text-[13px] font-medium text-text-muted shadow-card transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                {timetableOrientation === "horizontal" ? (
                  <>
                    <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Horizontal
                  </>
                ) : (
                  <>
                    <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Vertical
                  </>
                )}
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>

      {!semester && (
        <div className="surface-card mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs text-text-muted">
          <span>
            No active semester yet — week labels and classes will appear once you set one up.
          </span>
          <Link
            href="/settings?setup=1"
            className="font-medium text-text underline decoration-border-strong underline-offset-2 hover:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            Set up semester
          </Link>
        </div>
      )}

      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={`${view}-${navCounter}`}
          initial={{ opacity: 0, x: navDirection * 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -navDirection * 12, transition: { duration: 0.11 } }}
          transition={SPRING_SNAPPY}
        >
          {view === "month" && (
            <MonthView
              selectedDate={selectedDate}
              onSelectDate={goToDate}
              showClasses={showClasses}
              onOpenTask={openTask}
              onOpenClass={openClass}
            />
          )}
          {view === "week" && <WeekView days={weekDays} onOpenTask={openTask} onOpenClass={openClass} />}
          {view === "timetable" && (
            <TimetableView
              orientation={timetableOrientation}
              activeWeekOnly={thisWeekOnly ? currentTeachingWeek : null}
              onOpenClass={openClass}
            />
          )}
          {view === "agenda" && (
            <AgendaView
              selectedDate={selectedDate}
              onOpenTask={openTask}
              onOpenClass={openClass}
            />
          )}
        </motion.div>
      </AnimatePresence>

      <TaskEditor open={editorOpen} task={editingTask} onClose={closeEditor} />
      <ClassDetailsSheet {...sheetProps} />
    </>
  );
}

export default ScheduleView;
