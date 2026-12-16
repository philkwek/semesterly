"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { DataContextValue } from "./contract";
import { getAcademicWeek, weekLabel as labelFor, type AcademicWeek } from "@/lib/academic";
import type { AutomationRule, ClassSlot, ID, Module, Semester, Task } from "@/lib/types";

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

export function computeSemesterView(data: DataContextValue, now: Date): SemesterView {
  const semId = data.settings.activeSemesterId;
  const semester = data.semesters.find((s) => s.id === semId) ?? data.semesters[0] ?? null;
  const sid = semester?.id;
  const allModules = data.modules.filter((m) => m.semesterId === sid);
  const modules = allModules
    .filter((m) => !m.archived)
    .sort((a, b) => a.code.localeCompare(b.code));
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
}

const NowContext = createContext<Date | null>(null);
const SemesterContext = createContext<SemesterView | null>(null);

/**
 * Provides a single shared 1-minute `now` clock and memoized `SemesterView`
 * so individual rows and widgets do not each register their own interval
 * or re-filter collections.
 */
export function SemesterProvider({
  data,
  children,
}: {
  data: DataContextValue;
  children: ReactNode;
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const semesterValue = useMemo(() => computeSemesterView(data, now), [data, now]);

  return (
    <NowContext.Provider value={now}>
      <SemesterContext.Provider value={semesterValue}>{children}</SemesterContext.Provider>
    </NowContext.Provider>
  );
}

export function useSharedNow(): Date | null {
  return useContext(NowContext);
}

export function useSharedSemester(): SemesterView | null {
  return useContext(SemesterContext);
}
