"use client";

import { useState } from "react";
import clsx from "clsx";
import { ChevronDown, Eye, EyeOff, Funnel, Search, X } from "lucide-react";
import { loadTaskFilterPanelOpen, saveTaskFilterPanelOpen } from "@/lib/taskFilterPanelPrefs";
import type { LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Collapse, Input, Tabs } from "@/components/ui";
import { SPRING_SNAPPY } from "@/lib/motion";
import type { TabOption } from "@/components/ui";
import { KIND_META, moduleColor } from "@/lib/colors";
import type { ID, Module, TaskKind } from "@/lib/types";
import type { TaskGroupBy } from "./TaskList";

export type TaskStatusFilter = "all" | "todo" | "doing" | "done";

export interface TaskFiltersValue {
  search: string;
  moduleIds: ID[];
  kind: TaskKind | "all";
  status: TaskStatusFilter;
  groupBy: TaskGroupBy;
  /** Split each week by module (or each module by week). */
  nested: boolean;
  /** Leave done tasks out of the "All" status view. */
  hideDone: boolean;
}

export interface TaskFiltersProps {
  value: TaskFiltersValue;
  onChange: (patch: Partial<TaskFiltersValue>) => void;
  modules: Module[];
  counts?: { todo: number; doing: number; done: number; all: number };
}

const GROUP_OPTIONS: TabOption<TaskGroupBy>[] = [
  { value: "week", label: "By week" },
  { value: "module", label: "By module" },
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
  "pressable inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ease-[var(--ease-out)] " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9";

const CHIP_ACTIVE = "border-transparent bg-ink text-ink-fg";
const CHIP_IDLE = "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text";
const PANEL_CHIP_IDLE =
  "border-border bg-surface-2 text-text-muted hover:border-border-strong hover:text-text";

export function TaskFilters({ value, onChange, modules, counts }: TaskFiltersProps) {
  const [panelOpen, setPanelOpen] = useState(() => loadTaskFilterPanelOpen());

  const togglePanel = () => {
    setPanelOpen((current) => {
      const next = !current;
      saveTaskFilterPanelOpen(next);
      return next;
    });
  };

  const activeFilterCount =
    (value.kind === "all" ? 0 : 1) + value.moduleIds.length;
  const hasActiveFilters = activeFilterCount > 0;

  const statusOptions: TabOption<TaskStatusFilter>[] = [
    { value: "all", label: "All", count: counts?.all },
    { value: "todo", label: "Not done", count: counts?.todo },
    { value: "doing", label: "In-progress", count: counts?.doing },
    { value: "done", label: "Done", count: counts?.done },
  ];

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
            className="pl-9 pr-11"
          />
          <AnimatePresence>
            {value.search !== "" && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7 }}
                transition={SPRING_SNAPPY}
                onClick={() => onChange({ search: "" })}
                aria-label="Clear search"
                className="pressable absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-text-faint transition-colors ease-[var(--ease-out)] hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          aria-expanded={panelOpen}
          aria-controls="task-filter-panel"
          aria-label={
            hasActiveFilters ? `Filters, ${activeFilterCount} active` : "Filters"
          }
          onClick={togglePanel}
          className={clsx(
            "pressable inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
            hasActiveFilters ? CHIP_ACTIVE : CHIP_IDLE,
          )}
        >
          <Funnel className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Filters</span>
          {hasActiveFilters && (
            <span
              className="num inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-ink-fg/15 px-1 text-[11px] font-medium leading-none"
              aria-hidden="true"
            >
              {activeFilterCount}
            </span>
          )}
          <ChevronDown
            className={clsx(
              "h-3.5 w-3.5 transition-transform duration-200 ease-[var(--ease-out)]",
              panelOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      </div>

      <Collapse open={panelOpen}>
        <div
          id="task-filter-panel"
          className="surface-card flex flex-col gap-3 p-3 sm:flex-row sm:gap-5 sm:p-4"
        >
          <section className="min-w-0 flex-1" aria-label="Task type">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="label-mono">Task type</span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => onChange({ kind: "all", moduleIds: [] })}
                  className="pressable rounded-lg px-1.5 py-0.5 text-xs font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {KIND_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = value.kind === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onChange({ kind: option.value })}
                    className={clsx(CHIP_CLASS, selected ? CHIP_ACTIVE : PANEL_CHIP_IDLE)}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {option.label}
                  </button>
                );
              })}
            </div>
          </section>

          <div className="hidden w-px shrink-0 self-stretch bg-hairline sm:block" aria-hidden="true" />

          <section className="min-w-0 flex-1" aria-label="Modules">
            <span className="label-mono mb-2 block">Modules</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={value.moduleIds.length === 0}
                onClick={() => onChange({ moduleIds: [] })}
                className={clsx(
                  CHIP_CLASS,
                  value.moduleIds.length === 0 ? CHIP_ACTIVE : PANEL_CHIP_IDLE,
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
                      "font-mono",
                      selected ? CHIP_ACTIVE : PANEL_CHIP_IDLE,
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
          </section>
        </div>
      </Collapse>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs<TaskStatusFilter>
            size="sm"
            className="[&_button]:h-11 sm:[&_button]:h-9"
            options={statusOptions}
            value={value.status}
            onChange={(status) => onChange({ status })}
            ariaLabel="Status filter"
          />
          {value.status === "all" && (
            <button
              type="button"
              onClick={() => onChange({ hideDone: !value.hideDone })}
              className={clsx(CHIP_CLASS, value.hideDone ? CHIP_ACTIVE : CHIP_IDLE)}
            >
              {value.hideDone ? (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {value.hideDone ? "Show done" : "Hide done"}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs<TaskGroupBy>
            size="sm"
            className="[&_button]:h-11 sm:[&_button]:h-9"
            options={GROUP_OPTIONS}
            value={value.groupBy}
            onChange={(groupBy) => onChange({ groupBy })}
            ariaLabel="Group tasks by"
          />
          <button
            type="button"
            aria-pressed={value.nested}
            onClick={() => onChange({ nested: !value.nested })}
            className={clsx(CHIP_CLASS, "overflow-hidden", value.nested ? CHIP_ACTIVE : CHIP_IDLE)}
          >
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={value.groupBy}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRING_SNAPPY}
                className="inline-block"
              >
                {value.groupBy === "week" ? "Split by module" : "Split by week"}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      </div>
    </div>
  );
}

export default TaskFilters;
