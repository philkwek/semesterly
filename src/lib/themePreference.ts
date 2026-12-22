// Persists the user's theme choice on this device (localStorage).
// Theme is intentionally not part of account settings so each device keeps its own choice.

export const THEME_STORAGE_KEY = "semesterly:theme";
const THEME_CHANGE_EVENT = "semesterly:theme-change";

export type ThemePreference = "system" | "light" | "dark";

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem" | "removeItem">;

function getDefaultStorage(): Storage | undefined {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    return storage ?? undefined;
  } catch {
    // Accessing localStorage can throw (e.g. blocked storage in some browsers).
    return undefined;
  }
}

export function parseThemePreference(value: unknown): ThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function loadThemePreference(storage?: ReadStorage): ThemePreference {
  const store = storage ?? getDefaultStorage();
  if (!store) return "system";

  try {
    // "system" is stored as an absent key, matching the pre-paint script in layout.tsx.
    return parseThemePreference(store.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function saveThemePreference(theme: ThemePreference, storage?: WriteStorage): void {
  const store = storage ?? getDefaultStorage();
  if (store) {
    try {
      if (theme === "system") store.removeItem(THEME_STORAGE_KEY);
      else store.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // localStorage may be unavailable (private mode, quota); preference is best effort.
    }
  }
  notifyThemePreferenceChange();
}

function notifyThemePreferenceChange(): void {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function subscribeThemePreference(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) listener();
  };

  window.addEventListener("storage", onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, listener);
  };
}
