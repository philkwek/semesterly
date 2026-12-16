"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { materializeAll } from "@/lib/recurrence";
import { formatDue } from "@/lib/dates";
import { ShellInfoProvider } from "./ShellInfoContext";
import { QuickAddSheet } from "@/components/tasks/QuickAddSheet";
import { UpdatePrompt } from "./UpdatePrompt";
import { useAutoCanvasSync } from "@/hooks/useCanvasSync";

/**
 * App-wide background behaviour that has no UI of its own:
 * - feeds the sidebar's semester/week label
 * - keeps automation-generated tasks in step with their rules
 * - shows browser notifications shortly before deadlines (while the app is open)
 */
export function AppRuntime({ children }: { children: ReactNode }) {
  const { semester, weekLabel } = useSemester();
  return (
    <ShellInfoProvider semesterName={semester?.name} weekLabel={weekLabel || undefined}>
      <AutomationRunner />
      <DeadlineNotifier />
      <CanvasAutoSync />
      {children}
      <QuickAddSheet />
      <UpdatePrompt />
    </ShellInfoProvider>
  );
}

function CanvasAutoSync() {
  useAutoCanvasSync();
  return null;
}

function AutomationRunner() {
  const data = useData();
  const lastSig = useRef<string>("");

  useEffect(() => {
    if (!data.ready || data.rules.length === 0) return;
    // Re-run only when rules, semesters or modules change (not on every task edit).
    const sig = JSON.stringify([
      data.rules.map((r) => [r.id, r.updatedAt, r.enabled, r.excludedKeys.length]),
      data.semesters.map((s) => [s.id, s.startDate, s.teachingWeeks, s.recessAfterWeek]),
      data.modules.map((m) => [m.id, m.code]),
    ]);
    if (sig === lastSig.current) return;
    lastSig.current = sig;
    const { toUpsert, toDelete } = materializeAll(
      data.rules, data.semesters, data.modules, data.tasks, new Date(),
    );
    if (toUpsert.length) void data.bulkUpsertTasks(toUpsert);
    if (toDelete.length) void data.bulkDeleteTasks(toDelete);
  }, [data]);

  return null;
}

const NOTIFIED_KEY = "semesterly:notified";

function DeadlineNotifier() {
  const { tasks, now, moduleById } = useSemester();
  const { settings } = useData();
  const minutes = settings.notifyMinutesBefore;

  useEffect(() => {
    if (!minutes || typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    let sent: Record<string, true> = {};
    try {
      sent = JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? "{}");
    } catch {}
    const horizon = now.getTime() + minutes * 60_000;
    let changed = false;
    for (const t of tasks) {
      if (t.status === "done" || !t.due || t.kind === "event") continue;
      const due = new Date(t.due).getTime();
      if (due < now.getTime() || due > horizon) continue;
      const key = `${t.id}@${t.due}`;
      if (sent[key]) continue;
      sent[key] = true;
      changed = true;
      const mod = moduleById(t.moduleId);
      new Notification(mod ? `${mod.code} · ${t.title}` : t.title, {
        body: `Due ${formatDue(t.due, now)}`,
        tag: key,
        icon: "/icons/icon-192.png",
      });
    }
    if (changed) localStorage.setItem(NOTIFIED_KEY, JSON.stringify(sent));
  }, [tasks, now, minutes, moduleById]);

  return null;
}
