"use client";

import { useEffect, useMemo, useState } from "react";
import { useData } from "@/data/provider";
import {
  computeSemesterView,
  useSharedNow,
  useSharedSemester,
  type SemesterView,
} from "@/data/semesterContext";

export type { SemesterView };

/** Current time, re-rendering every minute (shared when inside `<AppProviders>`). */
export function useNow(intervalMs = 60_000): Date {
  const sharedNow = useSharedNow();
  const [localNow, setLocalNow] = useState(() => new Date());
  const useShared = sharedNow !== null && intervalMs === 60_000;

  useEffect(() => {
    if (useShared) return;
    const t = setInterval(() => setLocalNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs, useShared]);

  return useShared ? sharedNow : localNow;
}

export function useSemester(): SemesterView {
  const shared = useSharedSemester();
  const data = useData();
  const now = useNow();

  const fallback = useMemo(
    () => (shared ? null : computeSemesterView(data, now)),
    [shared, data, now],
  );

  return shared ?? fallback!;
}
