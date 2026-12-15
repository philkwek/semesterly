"use client";

import { createContext, useContext, useMemo } from "react";
import clsx from "clsx";

export interface ShellInfo {
  /** e.g. "Week 5 · Teaching" or "Reading week". */
  weekLabel?: string;
  /** e.g. "AY26/27 Sem 2". */
  semesterName?: string;
}

/** Default value is empty — populated by whoever knows the active semester. */
export const ShellInfoContext = createContext<ShellInfo>({});

export interface ShellInfoProviderProps extends ShellInfo {
  value?: ShellInfo;
  children: React.ReactNode;
}

/**
 * Provide semester/week info to the shell. Accepts either a `value` object or
 * direct `weekLabel` / `semesterName` props.
 */
export function ShellInfoProvider({
  value,
  weekLabel,
  semesterName,
  children,
}: ShellInfoProviderProps) {
  const resolvedSemester = value?.semesterName ?? semesterName;
  const resolvedWeek = value?.weekLabel ?? weekLabel;
  const merged = useMemo<ShellInfo>(
    () => ({ semesterName: resolvedSemester, weekLabel: resolvedWeek }),
    [resolvedSemester, resolvedWeek],
  );
  return <ShellInfoContext.Provider value={merged}>{children}</ShellInfoContext.Provider>;
}

export function useShellInfo(): ShellInfo {
  return useContext(ShellInfoContext);
}

/** Small sidebar block showing the current semester and week. Renders nothing if unset. */
export function ShellWeekLabel({ className }: { className?: string }) {
  const { weekLabel, semesterName } = useContext(ShellInfoContext);
  if (!semesterName && !weekLabel) return null;

  return (
    <div className={clsx("rounded-xl border border-border bg-surface px-3 py-2.5", className)}>
      {semesterName && (
        <p className="truncate text-xs font-medium leading-snug text-text">{semesterName}</p>
      )}
      {weekLabel && (
        <p className="mt-0.5 truncate text-xs leading-snug text-text-muted">{weekLabel}</p>
      )}
    </div>
  );
}
