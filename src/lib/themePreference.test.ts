import { describe, expect, it } from "vitest";
import {
  loadThemePreference,
  parseThemePreference,
  saveThemePreference,
  THEME_STORAGE_KEY,
} from "./themePreference";

function makeStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

describe("themePreference", () => {
  it("defaults to system when nothing is stored or storage is unavailable", () => {
    expect(loadThemePreference(makeStorage())).toBe("system");
    expect(loadThemePreference({ getItem: () => null })).toBe("system");
    expect(
      loadThemePreference({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe("system");
  });

  it("reads valid stored preferences and treats invalid values as system", () => {
    expect(loadThemePreference(makeStorage({ [THEME_STORAGE_KEY]: "light" }))).toBe("light");
    expect(loadThemePreference(makeStorage({ [THEME_STORAGE_KEY]: "dark" }))).toBe("dark");
    expect(loadThemePreference(makeStorage({ [THEME_STORAGE_KEY]: "system" }))).toBe("system");
    expect(loadThemePreference(makeStorage({ [THEME_STORAGE_KEY]: "sepia" }))).toBe("system");
    expect(parseThemePreference(null)).toBe("system");
  });

  it("saves explicit themes and removes the key for system", () => {
    const store = makeStorage();
    saveThemePreference("dark", store);
    expect(store.data.get(THEME_STORAGE_KEY)).toBe("dark");

    saveThemePreference("light", store);
    expect(store.data.get(THEME_STORAGE_KEY)).toBe("light");

    saveThemePreference("system", store);
    expect(store.data.has(THEME_STORAGE_KEY)).toBe(false);
    expect(loadThemePreference(store)).toBe("system");
  });
});
