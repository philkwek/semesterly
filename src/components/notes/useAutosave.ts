"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  AutosaveController,
  type AutosaveStatus,
} from "./autosaveController";

export interface UseAutosaveOptions {
  value: string;
  onSave: (value: string) => Promise<void>;
  delay?: number;
}

export interface UseAutosaveResult {
  draft: string;
  setDraft: (draft: string) => void;
  status: AutosaveStatus;
  flush: () => void;
  retry: () => void;
}

export function useAutosave({
  value,
  onSave,
  delay = 800,
}: UseAutosaveOptions): UseAutosaveResult {
  const [controller] = useState(
    () => new AutosaveController({ value, onSave, delay }),
  );

  useEffect(() => {
    controller.setOnSave(onSave);
  }, [controller, onSave]);

  useEffect(() => {
    controller.setDelay(delay);
  }, [controller, delay]);

  useEffect(() => {
    controller.setValue(value);
  }, [controller, value]);

  useEffect(() => {
    const handlePageHide = () => controller.flush();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") controller.flush();
    };

    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      controller.flush();
    };
  }, [controller]);

  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  const setDraft = useCallback(
    (draft: string) => controller.setDraft(draft),
    [controller],
  );

  const flush = useCallback(() => controller.flush(), [controller]);
  const retry = useCallback(() => controller.retry(), [controller]);

  return {
    draft: snapshot.draft,
    setDraft,
    status: snapshot.status,
    flush,
    retry,
  };
}
