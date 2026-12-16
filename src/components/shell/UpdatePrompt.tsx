"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui";
import { SPRING_MOMENTUM, SPRING_SNAPPY } from "@/lib/motion";
import { CURRENT_BUILD_ID, isNewerBuild } from "@/lib/updateCheck";

const INITIAL_CHECK_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 15 * 60_000;
const MIN_CHECK_GAP_MS = 60_000;

/**
 * Polls /api/version and shows a floating prompt to reload once a newer build
 * has been deployed. Installed PWAs have no reload button, so this is how they
 * pick up a new deploy when the user re-opens the app.
 */
export function UpdatePrompt() {
  const [newer, setNewer] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const currentBuildId = CURRENT_BUILD_ID;
    if (!currentBuildId || newer || dismissed) return;

    let cancelled = false;
    let inFlight = false;
    let lastCheck = 0;

    const check = async () => {
      if (cancelled || inFlight) return;
      const now = Date.now();
      if (lastCheck !== 0 && now - lastCheck < MIN_CHECK_GAP_MS) return;
      lastCheck = now;
      inFlight = true;
      try {
        const response = await fetch("/api/version", { cache: "no-store" });
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (!cancelled && isNewerBuild(currentBuildId, data)) {
          setNewer(true);
        }
      } catch {
        // Offline, dev, or malformed response: keep quiet.
      } finally {
        inFlight = false;
      }
    };

    const requestCheck = () => {
      void check();
    };

    const initialTimer = window.setTimeout(requestCheck, INITIAL_CHECK_DELAY_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") requestCheck();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", requestCheck);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") requestCheck();
    }, CHECK_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", requestCheck);
    };
  }, [newer, dismissed]);

  return (
    <AnimatePresence>
      {newer && !dismissed && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 16, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.94, transition: SPRING_SNAPPY }}
          transition={SPRING_MOMENTUM}
          className="material pointer-events-auto fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-4 z-50 flex max-w-[calc(100vw-6.5rem)] items-center gap-2 rounded-full py-1.5 pl-4 pr-1.5 text-text shadow-float lg:bottom-6 lg:left-60 lg:right-0 lg:mx-auto lg:w-fit lg:max-w-none"
        >
          <span className="label-mono whitespace-nowrap">
            New version<span className="hidden sm:inline"> available</span>
          </span>
          <Button variant="primary" size="sm" onClick={() => window.location.reload()}>
            Update
          </Button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss"
            className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-text-faint transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default UpdatePrompt;
