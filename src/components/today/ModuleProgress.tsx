"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ChevronRight, Layers } from "lucide-react";
import { Card, ProgressRing } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";
import { addDays, startOfISOWeek } from "@/lib/dates";
import type { Module, ModuleColor } from "@/lib/types";
import { SectionEmpty } from "./SectionEmpty";

const RING_COLORS: Record<ModuleColor, string> = {
  red: "#ef4444",
  orange: "#f97316",
  amber: "#f59e0b",
  green: "#22c55e",
  teal: "#14b8a6",
  blue: "#3b82f6",
  indigo: "#6366f1",
  violet: "#8b5cf6",
  pink: "#ec4899",
  slate: "#64748b",
};

interface ModuleStat {
  module: Module;
  done: number;
  total: number;
}

export function ModuleProgress() {
  const { modules, tasks, now } = useSemester();

  const stats = useMemo<ModuleStat[]>(() => {
    const weekStart = startOfISOWeek(now);
    // Everything due before next Monday counts as "due up to the end of this week".
    const cutoff = addDays(weekStart, 7).getTime();

    const counts = new Map<string, { done: number; total: number }>();
    for (const task of tasks) {
      if (!task.moduleId || !task.due) continue;
      const dueMs = Date.parse(task.due);
      if (!Number.isFinite(dueMs) || dueMs >= cutoff) continue;
      const entry = counts.get(task.moduleId) ?? { done: 0, total: 0 };
      entry.total += 1;
      if (task.status === "done") entry.done += 1;
      counts.set(task.moduleId, entry);
    }

    return modules.map((mod) => {
      const entry = counts.get(mod.id) ?? { done: 0, total: 0 };
      return { module: mod, done: entry.done, total: entry.total };
    });
  }, [modules, now, tasks]);

  return (
    <Card bare className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4 sm:px-5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight text-text">Module progress</h2>
        </div>
        <span className="text-xs text-text-muted">Due by Sunday</span>
      </div>

      {stats.length === 0 ? (
        <SectionEmpty
          icon={Layers}
          title="No modules yet"
          description="Add modules in Settings or import your timetable to track progress here."
          className="pb-7 pt-4"
        />
      ) : (
        <ul className="flex flex-col gap-1.5 px-3 pb-3 pt-1 sm:px-4">
          {stats.map(({ module: mod, done, total }) => {
            const ratio = total > 0 ? done / total : 0;
            const color = RING_COLORS[mod.color] ?? RING_COLORS.slate;
            return (
              <li key={mod.id}>
                <Link
                  href={`/modules/${mod.id}`}
                  className="group flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 transition-colors hover:border-border-strong hover:bg-surface-2/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <ProgressRing
                    value={ratio}
                    size={40}
                    strokeWidth={4}
                    color={color}
                    ariaLabel={
                      total === 0
                        ? `${mod.code}: no tasks due yet`
                        : `${mod.code}: ${done} of ${total} tasks done`
                    }
                  >
                    <span className="text-[10px] font-semibold tabular-nums text-text">
                      {total === 0 ? "–" : `${done}/${total}`}
                    </span>
                  </ProgressRing>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{mod.code}</p>
                    <p className="truncate text-xs text-text-muted">{mod.name}</p>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-text-faint transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export default ModuleProgress;
