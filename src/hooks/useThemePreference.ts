"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  loadThemePreference,
  saveThemePreference,
  subscribeThemePreference,
  type ThemePreference,
} from "@/lib/themePreference";

function getServerThemePreference(): ThemePreference {
  return "system";
}

/** Reads and updates the device-local theme preference. */
export function useThemePreference() {
  const theme = useSyncExternalStore(
    subscribeThemePreference,
    loadThemePreference,
    getServerThemePreference,
  );

  const setTheme = useCallback((next: ThemePreference) => {
    saveThemePreference(next);
  }, []);

  return { theme, setTheme };
}
