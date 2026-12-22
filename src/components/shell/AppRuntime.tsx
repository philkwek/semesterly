"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { materializeAll } from "@/lib/recurrence";
import {
  PUSH_DEVICE_KEY,
  isPushSupported,
  notifiedKey,
  registerServiceWorker,
  remindersToShow,
  showReminderNotification,
} from "@/lib/push/client";
import { loadReminders, syncPushDevice, syncReminderDocs } from "@/data/pushStore";
import {
  computeReminders,
  computeRetryableReminders,
  type ReminderDoc,
} from "@/lib/push/reminders";
import { ShellInfoProvider } from "./ShellInfoContext";
import { QuickAddSheet } from "@/components/tasks/QuickAddSheet";
import { UpdatePrompt } from "./UpdatePrompt";
import { useAutoCanvasSync } from "@/hooks/useCanvasSync";

/**
 * App-wide background behaviour that has no UI of its own:
 * - feeds the sidebar's semester/week label
 * - keeps automation-generated tasks in step with their rules
 * - syncs deadline reminders for Web Push (when signed in)
 * - shows browser notifications shortly before deadlines (while the app is open)
 */
export function AppRuntime({ children }: { children: ReactNode }) {
  const { semester, weekLabel } = useSemester();

  useEffect(() => {
    if (!isPushSupported()) return;
    registerServiceWorker().catch((error: unknown) => {
      console.warn("[push] service worker registration failed", error);
    });
  }, []);

  return (
    <ShellInfoProvider semesterName={semester?.name} weekLabel={weekLabel || undefined}>
      <NoteHeadingFontSync />
      <AutomationRunner />
      <DeadlineNotifier />
      <PushDeviceSync />
      <ReminderSync />
      <CanvasAutoSync />
      {children}
      <QuickAddSheet />
      <UpdatePrompt />
    </ShellInfoProvider>
  );
}

/** Mirrors the note heading font setting onto <html>, where globals.css picks it up. */
function NoteHeadingFontSync() {
  const { settings } = useData();
  const font = settings.noteHeadingFont;

  useEffect(() => {
    document.documentElement.dataset.noteHeadingFont = font;
  }, [font]);

  return null;
}

function CanvasAutoSync() {
  useAutoCanvasSync();
  return null;
}

function AutomationRunner() {
  const data = useData();
  const lastSig = useRef<string>("");

  useEffect(() => {
    // Each collection arrives on its own, so wait for the snapshot to stop changing.
    const timer = setTimeout(() => {
      // Stale cached tasks would overwrite newer ones, so also wait for the server.
      if (!data.ready || !data.synced || data.rules.length === 0) return;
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
    }, 300);
    return () => clearTimeout(timer);
  }, [data]);

  return null;
}

/** Re-checks the push subscription on start and when the account changes. */
function PushDeviceSync() {
  const { user, loading } = useAuth();
  const uid = user?.uid ?? null;

  useEffect(() => {
    if (loading) return;
    syncPushDevice(uid).catch((error: unknown) => {
      console.warn("[push] could not check this device's subscription", error);
    });
  }, [uid, loading]);

  return null;
}

const NOTIFIED_KEY = "semesterly:notified";
/** While the app is open, still show a reminder that came due up to a day ago (e.g. the tab was closed). */
const IN_APP_GRACE_MS = 24 * 60 * 60_000;

function DeadlineNotifier() {
  const { tasks, now } = useSemester();
  const { settings, modules } = useData();
  const reminders = settings.reminders;
  const router = useRouter();

  /** Shown or being shown, so a slow or unsaved notification is not repeated. */
  const showingRef = useRef(new Set<string>());

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      // Push already delivers on this device; skip the in-tab duplicate.
      if (localStorage.getItem(PUSH_DEVICE_KEY) === "1") return;
    } catch {
      // Storage unavailable; fall through to in-tab notifications.
    }
    if (Notification.permission !== "granted") return;

    const due = computeReminders(tasks, modules, reminders, now, IN_APP_GRACE_MS);
    if (due.length === 0) return;

    const readShown = (): Record<string, true> => {
      try {
        return JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? "{}") ?? {};
      } catch {
        return {};
      }
    };
    const writeShown = (shown: Record<string, true>) => {
      try {
        localStorage.setItem(NOTIFIED_KEY, JSON.stringify(shown));
      } catch {}
    };

    const shown = readShown();
    const { show, changed } = remindersToShow(shown, due, now.getTime());
    if (changed) writeShown(shown);
    for (const reminder of show) {
      const key = notifiedKey(reminder);
      if (showingRef.current.has(key)) continue;
      showingRef.current.add(key);
      void showReminderNotification(reminder, () => router.push(reminder.url)).then((ok) => {
        if (ok) writeShown({ ...readShown(), [key]: true });
        else showingRef.current.delete(key);
      });
    }
  }, [tasks, modules, now, reminders, router]);

  return null;
}

/**
 * Keeps the per-user reminder docs in Firestore in step with the user's tasks,
 * so the push sender can deliver deadline reminders while the app is closed.
 */
function ReminderSync() {
  const auth = useAuth();
  const data = useData();
  const uid = auth.mode === "firebase" ? auth.user?.uid ?? null : null;
  const { ready, tasks, modules, settings } = data;
  const reminders = settings.reminders;

  const existingRef = useRef<ReminderDoc[] | null>(null);
  const loadedUidRef = useRef<string | null>(null);
  const currentUidRef = useRef<string | null>(uid);
  const latestRef = useRef({ tasks, modules, reminders });
  const runningRef = useRef(false);
  const rerunRef = useRef(false);

  useEffect(() => {
    currentUidRef.current = uid;
    latestRef.current = { tasks, modules, reminders };
  }, [uid, tasks, modules, reminders]);

  const runSync = useCallback(async () => {
    if (runningRef.current) {
      rerunRef.current = true;
      return;
    }
    runningRef.current = true;
    try {
      do {
        rerunRef.current = false;
        const activeUid = currentUidRef.current;
        if (!activeUid) break;

        if (loadedUidRef.current !== activeUid) {
          existingRef.current = await loadReminders(activeUid);
          loadedUidRef.current = activeUid;
        }
        if (currentUidRef.current !== activeUid) {
          rerunRef.current = true;
          continue;
        }

        const latest = latestRef.current;
        const now = new Date();
        existingRef.current = await syncReminderDocs(
          activeUid,
          existingRef.current ?? [],
          computeReminders(latest.tasks, latest.modules, latest.reminders, now),
          computeRetryableReminders(latest.tasks, latest.modules, latest.reminders, now),
        );
      } while (rerunRef.current);
    } catch (error) {
      console.warn("[push] reminder sync failed", error);
    } finally {
      runningRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!uid || !ready) return;
    const debounce = setTimeout(() => {
      void runSync();
    }, 2000);
    const interval = setInterval(() => {
      void runSync();
    }, 15 * 60_000);
    return () => {
      clearTimeout(debounce);
      clearInterval(interval);
    };
  }, [uid, ready, tasks, modules, reminders, runSync]);

  return null;
}
