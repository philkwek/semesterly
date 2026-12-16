"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ChevronRight, Layers } from "lucide-react";
import { Card, ProgressRing } from "@/components/ui";
import { useSemester } from "@/hooks/useSemester";
import { addDays, startOfISOWeek } from "@/lib/dates";
import type { Module } from "@/lib/types";
import { SectionEmpty } from "./SectionEmpty";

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
    <section className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
          <h2 className="label-mono truncate">Module progress</h2>
        </div>
        <span className="shrink-0 text-xs text-text-muted">Due by Sunday</span>
      </div>

      <Card bare className="overflow-hidden">
        {stats.length === 0 ? (
          <SectionEmpty
            icon={Layers}
            title="No modules yet"
            description="Add modules in Settings or import your timetable to track progress here."
            className="pb-7 pt-4"
          />
        ) : (
          <ul className="flex flex-col divide-hairline">
            {stats.map(({ module: mod, done, total }) => {
              const ratio = total > 0 ? done / total : 0;
              return (
                <li key={mod.id}>
                  <Link
                    href={`/modules/${mod.id}`}
                    className="pressable group flex min-h-11 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:px-5"
                  >
                    <ProgressRing
                      value={ratio}
                      size={40}
                      strokeWidth={4}
                      color={`var(--color-${mod.color}-500)`}
                      ariaLabel={
                        total === 0
                          ? `${mod.code}: no tasks due yet`
                          : `${mod.code}: ${done} of ${total} tasks done`
                      }
                    >
                      <span className="num text-[10px] font-medium text-text">
                        {total === 0 ? "–" : `${done}/${total}`}
                      </span>
                    </ProgressRing>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-sm font-medium text-text">
                        {mod.code}
                      </p>
                      <p className="truncate text-xs text-text-muted">{mod.name}</p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-text-faint transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </section>
  );
}

export default ModuleProgress;
