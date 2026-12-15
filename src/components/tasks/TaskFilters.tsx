"use client";

import clsx from "clsx";
import { ChevronDown, Funnel, Search, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Input, Menu, Tabs } from "@/components/ui";
import type { MenuItem, TabOption } from "@/components/ui";
import { KIND_META, moduleColor } from "@/lib/colors";
import type { ID, Module, TaskKind } from "@/lib/types";
import type { TaskGroupBy } from "./TaskList";

export type TaskStatusFilter = "open" | "done" | "all";

export interface TaskFiltersValue {
  search: string;
  moduleIds: ID[];
  kind: TaskKind | "all";
  status: TaskStatusFilter;
  groupBy: TaskGroupBy;
}

export interface TaskFiltersProps {
  value: TaskFiltersValue;
  onChange: (patch: Partial<TaskFiltersValue>) => void;
  modules: Module[];
  counts?: { open: number; done: number; all: number };
}

const GROUP_OPTIONS: TabOption<TaskGroupBy>[] = [
  { value: "due", label: "Due" },
  { value: "module", label: "Module" },
  { value: "week", label: "Week" },
];

const KIND_OPTIONS: Array<{ value: TaskKind | "all"; label: string; icon: LucideIcon }> = [
  { value: "all", label: "All kinds", icon: Funnel },
  ...(Object.keys(KIND_META) as TaskKind[]).map((kind) => ({
    value: kind,
    label: KIND_META[kind].label,
    icon: KIND_META[kind].icon,
  })),
];

const CHIP_CLASS =
  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9";

export function TaskFilters({ value, onChange, modules, counts }: TaskFiltersProps) {
  const currentKind = value.kind === "all" ? null : KIND_META[value.kind];
  const CurrentKindIcon = currentKind?.icon ?? Funnel;
  const currentKindLabel = currentKind?.label ?? "All kinds";

  const statusOptions: TabOption<TaskStatusFilter>[] = [
    { value: "open", label: "Open", count: counts?.open },
    { value: "done", label: "Done", count: counts?.done },
    { value: "all", label: "All", count: counts?.all },
  ];

  const kindMenuItems: MenuItem[] = KIND_OPTIONS.map((option) => ({
    label: option.label,
    icon: option.icon,
    onSelect: () => onChange({ kind: option.value }),
  }));

  const toggleModule = (id: ID) => {
    const selected = value.moduleIds.includes(id);
    const moduleIds = selected
      ? value.moduleIds.filter((moduleId) => moduleId !== id)
      : [...value.moduleIds, id];
    onChange({ moduleIds });
  };

  return (
    <div className="mb-5 flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint"
            aria-hidden="true"
          />
          <Input
            type="text"
            value={value.search}
            onChange={(event) => onChange({ search: event.target.value })}
            placeholder="Search tasks…"
            aria-label="Search tasks"
            className="pl-9 pr-9"
          />
          {value.search !== "" && (
            <button
              type="button"
              onClick={() => onChange({ search: "" })}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-text-faint transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center rounded-xl border border-border bg-surface pl-2.5">
          <span className="text-xs font-medium text-text-muted">{currentKindLabel}</span>
          <Menu
            trigger={
              <span className="flex items-center gap-0.5">
                <CurrentKindIcon className="h-4 w-4" aria-hidden="true" />
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            }
            items={kindMenuItems}
            align="end"
            ariaLabel={`Filter by kind: ${currentKindLabel}`}
          />
        </div>
      </div>

      <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          aria-pressed={value.moduleIds.length === 0}
          onClick={() => onChange({ moduleIds: [] })}
          className={clsx(
            CHIP_CLASS,
            value.moduleIds.length === 0
              ? "border-accent/40 bg-accent-soft text-accent"
              : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text",
          )}
        >
          All modules
        </button>
        {modules.map((mod) => {
          const selected = value.moduleIds.includes(mod.id);
          const colors = moduleColor(mod.color);
          return (
            <button
              key={mod.id}
              type="button"
              aria-pressed={selected}
              onClick={() => toggleModule(mod.id)}
              className={clsx(
                CHIP_CLASS,
                selected
                  ? clsx(colors.soft, colors.text, colors.border)
                  : "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              <span
                className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", colors.dot)}
                aria-hidden="true"
              />
              {mod.code}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs<TaskStatusFilter>
          size="sm"
          options={statusOptions}
          value={value.status}
          onChange={(status) => onChange({ status })}
          ariaLabel="Status filter"
        />
        <Tabs<TaskGroupBy>
          size="sm"
          options={GROUP_OPTIONS}
          value={value.groupBy}
          onChange={(groupBy) => onChange({ groupBy })}
          ariaLabel="Group tasks by"
        />
      </div>
    </div>
  );
}

export default TaskFilters;
