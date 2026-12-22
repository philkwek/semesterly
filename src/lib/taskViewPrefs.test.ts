import { describe, expect, it } from "vitest";
import { loadTaskViewPrefs, saveTaskViewPrefs, TASK_VIEW_STORAGE_KEY } from "./taskViewPrefs";
import type { TaskFiltersValue } from "@/components/tasks";

interface FakeStorage {
  data: Map<string, string>;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function createFakeStorage(options: { failGet?: boolean; failSet?: boolean } = {}): FakeStorage {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) {
      if (options.failGet) throw new Error("storage blocked");
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (options.failSet) throw new Error("quota exceeded");
      data.set(key, value);
    },
  };
}

const fullFilters: TaskFiltersValue = {
  search: "algebra homework",
  moduleIds: ["mod-1", "mod-2"],
  kind: "exam",
  status: "all",
  groupBy: "week",
  nested: true,
  hideDone: true,
};

describe("taskViewPrefs", () => {
  it("round trips the view choices and never stores the search text", () => {
    const storage = createFakeStorage();

    saveTaskViewPrefs(fullFilters, storage);

    const raw = storage.data.get(TASK_VIEW_STORAGE_KEY);
    expect(raw).toBeDefined();
    expect(raw).not.toContain("search");
    expect(raw).not.toContain("algebra");

    expect(loadTaskViewPrefs(storage)).toEqual({
      groupBy: "week",
      nested: true,
      hideDone: true,
      status: "all",
      kind: "exam",
      moduleIds: ["mod-1", "mod-2"],
    });
  });

  it("returns null for garbage JSON and non-object payloads", () => {
    const storage = createFakeStorage();

    storage.data.set(TASK_VIEW_STORAGE_KEY, "not json {{{");
    expect(loadTaskViewPrefs(storage)).toBeNull();

    for (const payload of ["null", "[]", '"week"', "42"]) {
      storage.data.set(TASK_VIEW_STORAGE_KEY, payload);
      expect(loadTaskViewPrefs(storage)).toBeNull();
    }
  });

  it("returns null when storage is empty", () => {
    const storage = createFakeStorage();
    expect(loadTaskViewPrefs(storage)).toBeNull();
  });

  it("drops invalid enum values and invalid moduleIds, keeping valid fields", () => {
    const storage = createFakeStorage();

    storage.data.set(
      TASK_VIEW_STORAGE_KEY,
      JSON.stringify({
        groupBy: "month",
        status: "done",
        kind: "alien",
        moduleIds: "mod-1",
      }),
    );
    expect(loadTaskViewPrefs(storage)).toEqual({ status: "done" });

    storage.data.set(
      TASK_VIEW_STORAGE_KEY,
      JSON.stringify({
        groupBy: "module",
        status: "maybe",
        kind: "all",
        moduleIds: ["mod-1", 7],
      }),
    );
    expect(loadTaskViewPrefs(storage)).toEqual({ groupBy: "module", kind: "all" });

    storage.data.set(
      TASK_VIEW_STORAGE_KEY,
      JSON.stringify({
        groupBy: "bogus",
        status: "bogus",
        kind: "bogus",
        moduleIds: null,
      }),
    );
    expect(loadTaskViewPrefs(storage)).toBeNull();
  });

  it("keeps valid moduleIds and all valid kinds", () => {
    const storage = createFakeStorage();

    storage.data.set(
      TASK_VIEW_STORAGE_KEY,
      JSON.stringify({
        groupBy: "module",
        status: "doing",
        kind: "assignment",
        moduleIds: ["mod-1", "mod-2"],
      }),
    );
    expect(loadTaskViewPrefs(storage)).toEqual({
      groupBy: "module",
      status: "doing",
      kind: "assignment",
      moduleIds: ["mod-1", "mod-2"],
    });
  });

  it("maps removed due/none groupings to week", () => {
    const storage = createFakeStorage();
    for (const groupBy of ["due", "none"]) {
      storage.data.set(TASK_VIEW_STORAGE_KEY, JSON.stringify({ groupBy }));
      expect(loadTaskViewPrefs(storage)).toEqual({ groupBy: "week" });
    }
  });

  it("maps the legacy open status to all", () => {
    const storage = createFakeStorage();
    storage.data.set(TASK_VIEW_STORAGE_KEY, JSON.stringify({ status: "open" }));
    expect(loadTaskViewPrefs(storage)).toEqual({ status: "all" });
  });

  it("returns null when reading throws and does not throw when writing throws", () => {
    const brokenRead = createFakeStorage({ failGet: true });
    expect(loadTaskViewPrefs(brokenRead)).toBeNull();

    const brokenWrite = createFakeStorage({ failSet: true });
    expect(() => saveTaskViewPrefs(fullFilters, brokenWrite)).not.toThrow();
  });
});
