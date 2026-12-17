import { describe, expect, it } from "vitest";
import {
  loadTaskFilterPanelOpen,
  saveTaskFilterPanelOpen,
  TASK_FILTER_PANEL_KEY,
} from "./taskFilterPanelPrefs";

function fakeStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(TASK_FILTER_PANEL_KEY, initial);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("taskFilterPanelPrefs", () => {
  it("round trips the open state", () => {
    const storage = fakeStorage();
    saveTaskFilterPanelOpen(true, storage);
    expect(loadTaskFilterPanelOpen(storage)).toBe(true);
    saveTaskFilterPanelOpen(false, storage);
    expect(loadTaskFilterPanelOpen(storage)).toBe(false);
  });

  it("ignores garbage and missing values", () => {
    expect(loadTaskFilterPanelOpen(fakeStorage())).toBe(false);
    expect(loadTaskFilterPanelOpen(fakeStorage("not json"))).toBe(false);
    expect(loadTaskFilterPanelOpen(fakeStorage('"true"'))).toBe(false);
  });
});
