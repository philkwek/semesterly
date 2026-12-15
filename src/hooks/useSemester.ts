"use client";

import { useEffect, useMemo, useState } from "react";
import { useData } from "@/data/provider";
import { getAcademicWeek, weekLabel as labelFor, type AcademicWeek } from "@/lib/academic";
import type { AutomationRule, ClassSlot, ID, Module, Semester, Task } from "@/lib/types";

/** Current time, re-rendering every minute. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export interface SemesterView {
  ready: boolean;
  semester: Semester | null;
  modules: Module[];
  allModules: Module[];
  moduleById: (id: ID | null | undefined) => Module | null;
  tasks: Task[];
  slots: ClassSlot[];
  rules: AutomationRule[];
  now: Date;
  week: AcademicWeek | null;
  weekLabel: string;
}

export function useSemester(): SemesterView {
  const data = useData();
  const now = useNow();
  const semId = data.settings.activeSemesterId;

  return useMemo(() => {
    const semester = data.semesters.find((s) => s.id === semId) ?? data.semesters[0] ?? null;
    const sid = semester?.id;
    const allModules = data.modules.filter((m) => m.semesterId === sid);
    const modules = allModules.filter((m) => !m.archived).sort((a, b) => a.code.localeCompare(b.code));
    const byId = new Map(data.modules.map((m) => [m.id, m]));
    const week = semester ? getAcademicWeek(semester, now) : null;
    return {
      ready: data.ready,
      semester,
      modules,
      allModules,
      moduleById: (id) => (id ? byId.get(id) ?? null : null),
      tasks: data.tasks.filter((t) => t.semesterId === sid),
      slots: data.slots.filter((s) => s.semesterId === sid),
      rules: data.rules.filter((r) => r.semesterId === sid),
      now,
      week,
      weekLabel: week ? labelFor(week) : "",
    };
  }, [data, semId, now]);
}
