"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { SPRING_SNAPPY } from "@/lib/motion";
import { TaskEditor, TaskFilters, TaskList } from "@/components/tasks";
import type { TaskFiltersValue, TaskGroupBy, TaskStatusFilter } from "@/components/tasks";
import { useQuickAdd } from "@/components/shell/QuickAddContext";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { KIND_META } from "@/lib/colors";
import { calendarDayDiff, startOfISOWeek } from "@/lib/dates";
import { loadTaskViewPrefs, saveTaskViewPrefs } from "@/lib/taskViewPrefs";
import type { TaskViewPrefs } from "@/lib/taskViewPrefs";
import type { TaskKind } from "@/lib/types";

const VALID_KINDS = Object.keys(KIND_META) as TaskKind[];
const FILTER_PARAM_NAMES = ["q", "module", "kind", "status", "group", "split", "done"] as const;
const GROUP_ORDER: TaskGroupBy[] = ["week", "module"];

interface SearchParamsLike {
  get(name: string): string | null;
  getAll(name: string): string[];
}

function parseFilters(params: SearchParamsLike): TaskFiltersValue {
  const moduleIds = params.getAll("module").filter(Boolean);

  const kindRaw = params.get("kind");
  const kind: TaskKind | "all" =
    kindRaw && (VALID_KINDS as string[]).includes(kindRaw) ? (kindRaw as TaskKind) : "all";

  const statusRaw = params.get("status");
  const status: TaskStatusFilter =
    statusRaw === "todo" || statusRaw === "doing" || statusRaw === "done" ? statusRaw : "all";

  const groupRaw = params.get("group");
  const groupBy: TaskGroupBy =
    groupRaw === "module" ? "module" : "week";

  return {
    search: params.get("q") ?? "",
    moduleIds,
    kind,
    status,
    groupBy,
    nested: params.get("split") === "1",
    showDone: params.get("done") === "show",
  };
}

function filtersToQuery(filters: TaskFiltersValue): string {
  const params = new URLSearchParams();
  if (filters.search.trim() !== "") params.set("q", filters.search);
  for (const moduleId of filters.moduleIds) params.append("module", moduleId);
  if (filters.kind !== "all") params.set("kind", filters.kind);
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.groupBy !== "week") params.set("group", filters.groupBy);
  if (filters.nested) params.set("split", "1");
  if (filters.showDone) params.set("done", "show");
  return params.toString();
}

function hasFilterParams(params: SearchParamsLike): boolean {
  return FILTER_PARAM_NAMES.some((name) => params.get(name) !== null);
}

function filtersFromPrefs(prefs: Partial<TaskViewPrefs> | null): TaskFiltersValue {
  return {
    search: "",
    moduleIds: prefs?.moduleIds ?? [],
    kind: prefs?.kind ?? "all",
    status: prefs?.status ?? "all",
    groupBy: prefs?.groupBy ?? "week",
    nested: prefs?.nested ?? false,
    showDone: prefs?.showDone ?? false,
  };
}

interface FiltersViewState {
  /** URL query string this state was aligned with. */
  baseQuery: string;
  /** URL query string the filters encode (edit target / restored view). */
  query: string;
  filters: TaskFiltersValue;
  /** True when filters were restored from stored prefs on a URL without filter params. */
  fromPrefs: boolean;
}

function viewStateForUrl(params: SearchParamsLike, queryKey: string): FiltersViewState {
  if (hasFilterParams(params)) {
    return {
      baseQuery: queryKey,
      query: queryKey,
      filters: parseFilters(params),
      fromPrefs: false,
    };
  }
  const filters = filtersFromPrefs(loadTaskViewPrefs());
  return {
    baseQuery: queryKey,
    query: filtersToQuery(filters),
    filters,
    fromPrefs: true,
  };
}

export default function TasksPage() {
  return (
    <Suspense fallback={<TasksSkeleton subtitle="Loading your tasks…" />}>
      <TasksView />
    </Suspense>
  );
}

function TasksSkeleton({ subtitle }: { subtitle?: string }) {
  return (
    <>
      <PageHeader title="Tasks" subtitle={subtitle} />
      <div className="mb-5 flex flex-col gap-2.5">
        <div className="flex gap-2">
          <Skeleton className="h-11 flex-1" />
          <Skeleton className="h-11 w-24 shrink-0 rounded-full" />
        </div>
        <div className="flex gap-2 overflow-hidden">
          <Skeleton className="h-9 w-24 shrink-0 rounded-full" />
          <Skeleton className="h-9 w-24 shrink-0 rounded-full" />
          <Skeleton className="h-9 w-24 shrink-0 rounded-full" />
        </div>
      </div>
      <div className="surface-card divide-hairline overflow-hidden">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="px-4 py-3">
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </div>
    </>
  );
}

function TasksView() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { ready, semester, modules, tasks, now, moduleById } = useSemester();
  const { openQuickAdd } = useQuickAdd();

  // `?task=<id>` opens that task (reminder notifications link here). It is kept
  // out of queryKey so it never counts as a filter.
  const linkedTaskId = searchParams.get("task");
  const filterParams = new URLSearchParams(searchParams.toString());
  filterParams.delete("task");
  const queryKey = filterParams.toString();
  // Looked up across all semesters, since a reminder may be for an inactive one.
  const { tasks: allTasks } = useData();
  const linkedTask = linkedTaskId
    ? allTasks.find((task) => task.id === linkedTaskId) ?? null
    : null;

  const [transitionDir, setTransitionDir] = useState<1 | -1 | 0>(0);
  const [viewState, setViewState] = useState<FiltersViewState>(() =>
    viewStateForUrl(searchParams, queryKey),
  );
  const matchesUrl = queryKey === viewState.query || queryKey === viewState.baseQuery;
  const view = matchesUrl ? viewState : viewStateForUrl(searchParams, queryKey);
  // A saved module filter can name one that is archived, deleted or from another
  // semester. It has no chip to turn it off, so leave it out.
  const filters = useMemo(
    () =>
      ready
        ? {
            ...view.filters,
            moduleIds: view.filters.moduleIds.filter((id) => modules.some((mod) => mod.id === id)),
          }
        : view.filters,
    [modules, ready, view.filters],
  );
  const restoredQuery = view.fromPrefs ? view.query : null;

  useEffect(() => {
    // Closing the linked task restores the query; replacing now would close it.
    if (restoredQuery === null || linkedTaskId !== null) return;
    if (restoredQuery === "" || restoredQuery === queryKey) return;
    router.replace(`${pathname}?${restoredQuery}`, { scroll: false });
  }, [linkedTaskId, pathname, queryKey, restoredQuery, router]);

  const viewQuery = view.query;
  const closeLinkedTask = useCallback(() => {
    window.history.replaceState(null, "", viewQuery ? `${pathname}?${viewQuery}` : pathname);
  }, [pathname, viewQuery]);

  const updateFilters = useCallback(
    (patch: Partial<TaskFiltersValue>) => {
      if (patch.groupBy !== undefined && patch.groupBy !== filters.groupBy) {
        setTransitionDir(
          GROUP_ORDER.indexOf(patch.groupBy) > GROUP_ORDER.indexOf(filters.groupBy) ? 1 : -1,
        );
      } else if (patch.nested !== undefined && patch.nested !== filters.nested) {
        setTransitionDir(0);
      }
      const next: TaskFiltersValue = { ...filters, ...patch };
      const query = filtersToQuery(next);
      setViewState({ baseQuery: queryKey, query, filters: next, fromPrefs: false });
      const nonSearchChanged =
        next.groupBy !== filters.groupBy ||
        next.nested !== filters.nested ||
        next.showDone !== filters.showDone ||
        next.status !== filters.status ||
        next.kind !== filters.kind ||
        next.moduleIds.length !== filters.moduleIds.length ||
        next.moduleIds.some((id, index) => id !== filters.moduleIds[index]);
      if (nonSearchChanged) saveTaskViewPrefs(next);
      if (query !== queryKey) {
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      }
    },
    [filters, pathname, queryKey, router],
  );

  const openTasks = useMemo(() => tasks.filter((task) => task.status !== "done"), [tasks]);
  const todoCount = tasks.filter((task) => task.status === "todo").length;
  const doingCount = tasks.filter((task) => task.status === "doing").length;
  const doneCount = tasks.length - openTasks.length;

  const dueThisWeek = useMemo(() => {
    if (!ready || !semester) return 0;
    const weekStart = startOfISOWeek(now);
    return openTasks.filter((task) => {
      if (!task.due) return false;
      const dueDate = new Date(task.due);
      if (Number.isNaN(dueDate.getTime())) return false;
      const offset = calendarDayDiff(weekStart, dueDate);
      return offset >= 0 && offset <= 6;
    }).length;
  }, [openTasks, now, ready, semester]);

  const filtered = useMemo(() => {
    let list = tasks;
    if (filters.status !== "all") {
      list = list.filter((task) => task.status === filters.status);
    } else if (!filters.showDone) {
      list = list.filter((task) => task.status !== "done");
    }
    if (filters.kind !== "all") {
      list = list.filter((task) => task.kind === filters.kind);
    }
    if (filters.moduleIds.length > 0) {
      const allowed = new Set(filters.moduleIds);
      list = list.filter((task) => task.moduleId !== null && allowed.has(task.moduleId));
    }
    const query = filters.search.trim().toLowerCase();
    if (query !== "") {
      list = list.filter((task) => {
        if (task.title.toLowerCase().includes(query)) return true;
        if (task.notes.toLowerCase().includes(query)) return true;
        const mod = moduleById(task.moduleId);
        if (mod) {
          if (mod.code.toLowerCase().includes(query)) return true;
          if (mod.name.toLowerCase().includes(query)) return true;
        }
        return false;
      });
    }
    return list;
  }, [filters, moduleById, tasks]);

  if (!ready) {
    return <TasksSkeleton subtitle="Loading your tasks…" />;
  }

  if (!semester) {
    return (
      <>
        <PageHeader title="Tasks" subtitle="No active semester yet" />
        <EmptyState
          icon={CalendarDays}
          title="Set up a semester first"
          description="Tasks belong to a semester. Add or pick one in Settings to get started."
          action={
            <Button
              onClick={() => {
                router.push("/settings");
              }}
            >
              Go to Settings
            </Button>
          }
        />
      </>
    );
  }

  const hasActiveFilters =
    filters.search.trim() !== "" ||
    filters.moduleIds.length > 0 ||
    filters.kind !== "all" ||
    filters.status !== "all";

  const onlyDoneHidden =
    !hasActiveFilters && !filters.showDone && doneCount > 0 && openTasks.length === 0;
  const emptyTitle = onlyDoneHidden
    ? "Everything is done"
    : hasActiveFilters
      ? "No tasks match"
      : "No tasks yet";
  const emptyDescription = onlyDoneHidden
    ? "Choose Show done to see your finished tasks."
    : hasActiveFilters
      ? "Try another search or clear the filters."
      : "Add your first task — press N on desktop or tap the + button.";

  return (
    <>
      <PageHeader
        title="Tasks"
        subtitle={`${openTasks.length} open · ${dueThisWeek} due this week`}
        actions={
          <span className="hidden sm:inline-flex">
            <Button
              size="sm"
              onClick={() => openQuickAdd()}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              New task
            </Button>
          </span>
        }
      />
      <TaskFilters
        value={filters}
        onChange={updateFilters}
        modules={modules}
        counts={{ todo: todoCount, doing: doingCount, done: doneCount, all: tasks.length }}
      />
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={`${filters.groupBy}:${filters.nested ? "nested" : "flat"}`}
          initial={
            transitionDir === 0
              ? { opacity: 0, y: 6 }
              : { opacity: 0, x: transitionDir * 12 }
          }
          animate={{ opacity: 1, x: 0, y: 0 }}
          exit={
            transitionDir === 0
              ? { opacity: 0, y: -4, transition: { duration: 0.12, ease: [0.32, 0.72, 0, 1] } }
              : { opacity: 0, x: -transitionDir * 10, transition: { duration: 0.12, ease: [0.32, 0.72, 0, 1] } }
          }
          transition={SPRING_SNAPPY}
        >
          <TaskList
            tasks={filtered}
            groupBy={filters.groupBy}
            nested={filters.nested}
            emptyTitle={emptyTitle}
            emptyDescription={emptyDescription}
          />
        </motion.div>
      </AnimatePresence>
      <TaskEditor open={linkedTask !== null} task={linkedTask} onClose={closeLinkedTask} />
    </>
  );
}
