"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

export interface QuickAddPrefill {
  /** ISO date (or datetime) the new task should be due. */
  due?: string;
  /** Module to preselect. */
  moduleId?: string;
}

export interface QuickAddContextValue {
  open: boolean;
  prefill?: QuickAddPrefill;
  openQuickAdd: (prefill?: QuickAddPrefill) => void;
  close: () => void;
}

export const QuickAddContext = createContext<QuickAddContextValue | null>(null);

export function QuickAddProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [prefill, setPrefill] = useState<QuickAddPrefill | undefined>(undefined);

  const openQuickAdd = useCallback((next?: QuickAddPrefill) => {
    setPrefill(next);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  const value = useMemo<QuickAddContextValue>(
    () => ({ open, prefill, openQuickAdd, close }),
    [open, prefill, openQuickAdd, close],
  );

  return <QuickAddContext.Provider value={value}>{children}</QuickAddContext.Provider>;
}

export function useQuickAdd(): QuickAddContextValue {
  const ctx = useContext(QuickAddContext);
  if (!ctx) throw new Error("useQuickAdd must be used within <QuickAddProvider>");
  return ctx;
}
