import { describe, expect, it } from "vitest";
import { COLLAPSED_GROUPS_KEY, loadCollapsedGroups, saveCollapsedGroups } from "./collapsedGroups";

function fakeStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(COLLAPSED_GROUPS_KEY, initial);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("collapsedGroups", () => {
  it("round trips the collapsed set", () => {
    const storage = fakeStorage();
    saveCollapsedGroups(new Set(["tasks:week:a", "tasks:module:b"]), storage);
    expect(loadCollapsedGroups(storage)).toEqual(new Set(["tasks:week:a", "tasks:module:b"]));
  });

  it("ignores garbage and non-string entries", () => {
    expect(loadCollapsedGroups(fakeStorage("not json"))).toEqual(new Set());
    expect(loadCollapsedGroups(fakeStorage('{"a":1}'))).toEqual(new Set());
    expect(loadCollapsedGroups(fakeStorage('["a", 1, null]'))).toEqual(new Set(["a"]));
    expect(loadCollapsedGroups(fakeStorage())).toEqual(new Set());
  });
});
