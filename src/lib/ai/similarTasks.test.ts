import { describe, expect, it, vi } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { SimilarAiRequest, SimilarAiResponse } from "@/lib/ai/contract";
import {
  buildSimilarBatches,
  runSimilarCheck,
  type SimilarBatch,
  type SimilarResult,
} from "./similarTasks";
import type { CanvasPendingItem, Module, Task } from "@/lib/types";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: "mod-1",
    title: "PS3: Dijkstra",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 3,
    due: "2027-02-19T23:59:00+08:00",
    allDay: false,
    subtasks: [],
    source: "manual",
    createdAt: "2026-12-01T00:00:00+08:00",
    updatedAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

function makePending(overrides: Partial<CanvasPendingItem> = {}): CanvasPendingItem {
  return {
    id: "item-1",
    ref: "canvas:assignment:1",
    courseId: 1,
    semesterId: "sem-1",
    moduleId: "mod-1",
    title: "Graph algorithms homework",
    notes: "",
    kind: "assignment",
    priority: 3,
    due: "2027-02-19T23:59:00+08:00",
    allDay: false,
    submitted: false,
    createdAt: "2026-12-01T00:00:00+08:00",
    updatedAt: "2027-02-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeModule(overrides: Partial<Module> = {}): Module {
  return {
    id: "mod-1",
    semesterId: "sem-1",
    code: "CS2040S",
    name: "Data Structures and Algorithms",
    color: "blue",
    archived: false,
    createdAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

function isoDay(day: number): string {
  return new Date(Date.UTC(2027, 1, day, 12)).toISOString();
}

function makeBatch(itemIds: string[]): SimilarBatch {
  const updatedAt = "2027-02-01T00:00:00.000Z";
  return {
    request: {
      moduleCode: "CS2040S",
      items: itemIds.map((id) => ({
        id,
        title: `Item ${id}`,
        kind: "assignment",
        due: null,
      })),
      tasks: [{ id: "task-1", title: "Task 1", kind: "assignment", due: null }],
    },
    items: itemIds.map((id) => ({ id, updatedAt, key: `key-${id}` })),
  };
}

describe("buildSimilarBatches", () => {
  it("skips items the rule matcher already flags", () => {
    const tasks = [makeTask()];
    const modules = [makeModule()];
    const pending = [
      makePending({ id: "item-1", title: "Problem Set 3" }),
      makePending({ id: "item-2", title: "Graph algorithms homework" }),
    ];
    const batches = buildSimilarBatches({ pending, tasks, modules });
    expect(batches).toHaveLength(1);
    expect(batches[0].request.items.map((item) => item.id)).toEqual(["item-2"]);
  });

  it("skips an item whose stored key already matches", () => {
    const tasks = [makeTask()];
    const modules = [makeModule()];
    const item = makePending();
    const first = buildSimilarBatches({ pending: [item], tasks, modules });
    const key = first[0].items[0].key;

    const unchanged = buildSimilarBatches({
      pending: [{ ...item, similar: { key, taskId: null } }],
      tasks,
      modules,
    });
    expect(unchanged).toEqual([]);

    const changed = buildSimilarBatches({
      pending: [{ ...item, similar: { key: "stale", taskId: null } }],
      tasks,
      modules,
    });
    expect(changed).toHaveLength(1);
  });

  it("changes the key when a module task is added", () => {
    const modules = [makeModule()];
    const tasks = [makeTask()];
    const item = makePending();
    const key1 = buildSimilarBatches({ pending: [item], tasks, modules })[0].items[0].key;
    const key2 = buildSimilarBatches({
      pending: [item],
      tasks: [...tasks, makeTask({ id: "task-2", title: "Lab 4: BSTs" })],
      modules,
    })[0].items[0].key;
    expect(key2).not.toBe(key1);

    const otherModule = buildSimilarBatches({
      pending: [item],
      tasks: [...tasks, makeTask({ id: "task-3", moduleId: "mod-2", title: "Essay" })],
      modules,
    })[0].items[0].key;
    expect(otherModule).toBe(key1);
  });

  it("splits items into chunks of similarMaxItems", () => {
    const tasks = [makeTask({ title: "Zzz unrelated" })];
    const modules = [makeModule()];
    const pending = Array.from({ length: 25 }, (_, i) =>
      makePending({ id: `item-${i}`, title: `Reading response ${i}`, due: null }),
    );
    const batches = buildSimilarBatches({ pending, tasks, modules });
    expect(batches).toHaveLength(2);
    expect(batches[0].request.items).toHaveLength(AI_LIMITS.similarMaxItems);
    expect(batches[0].items).toHaveLength(AI_LIMITS.similarMaxItems);
    expect(batches[1].request.items).toHaveLength(5);
    expect(batches[1].items).toHaveLength(5);
  });

  it("caps candidate tasks at 40 by due closeness, stable on ties", () => {
    const item = makePending({
      id: "item-1",
      title: "Graph homework",
      due: isoDay(10),
    });
    const tasks = Array.from({ length: 45 }, (_, i) =>
      makeTask({
        id: `task-${String(i).padStart(2, "0")}`,
        title: `Unrelated ${i}`,
        due: isoDay(i + 1),
      }),
    );
    const batches = buildSimilarBatches({ pending: [item], tasks, modules: [makeModule()] });
    expect(batches).toHaveLength(1);
    const sent = batches[0].request.tasks;
    expect(sent).toHaveLength(AI_LIMITS.similarMaxTasks);
    // Day 10 (index 9) is closest; days 9 and 11 tie, earlier index first.
    expect(sent[0].id).toBe("task-09");
    expect(sent[1].id).toBe("task-08");
    expect(sent[2].id).toBe("task-10");
    // The five farthest days (41..45) are cut.
    expect(sent.some((task) => task.id === "task-44")).toBe(false);
    expect(sent.some((task) => task.id === "task-00")).toBe(true);
  });

  it("puts undated candidates last and drops them when over the cap", () => {
    const item = makePending({ title: "Graph homework", due: isoDay(5) });
    const tasks = [
      makeTask({ id: "undated-1", title: "Zzz unrelated", due: null }),
      makeTask({ id: "dated-later", title: "Zzz unrelated", due: isoDay(20) }),
      makeTask({ id: "dated-close", title: "Zzz unrelated", due: isoDay(5) }),
      makeTask({ id: "undated-2", title: "Zzz unrelated", due: null }),
    ];
    const batches = buildSimilarBatches({
      pending: [item],
      tasks,
      modules: [makeModule()],
    });
    expect(batches[0].request.tasks.map((task) => task.id)).toEqual([
      "dated-close",
      "dated-later",
      "undated-1",
      "undated-2",
    ]);
  });

  it("compares null-module items against every task and module items only against theirs", () => {
    const tasks = [
      makeTask({ id: "task-a", moduleId: "mod-1", title: "PS3: Dijkstra" }),
      makeTask({ id: "task-b", moduleId: "mod-2", title: "Lab 4: Circuits" }),
    ];
    const modules = [
      makeModule({ id: "mod-1", code: "CS2040S" }),
      makeModule({ id: "mod-2", code: "EE2026" }),
    ];
    const pending = [
      makePending({ id: "item-null", moduleId: null, title: "Graph algorithms homework" }),
      makePending({ id: "item-mod", moduleId: "mod-1", title: "Some other work" }),
    ];
    const batches = buildSimilarBatches({ pending, tasks, modules });
    expect(batches).toHaveLength(2);

    const nullBatch = batches.find((batch) => batch.request.items[0].id === "item-null");
    expect(nullBatch?.request.moduleCode).toBeNull();
    expect(nullBatch?.request.tasks.map((task) => task.id)).toEqual(["task-a", "task-b"]);

    const modBatch = batches.find((batch) => batch.request.items[0].id === "item-mod");
    expect(modBatch?.request.moduleCode).toBe("CS2040S");
    expect(modBatch?.request.tasks.map((task) => task.id)).toEqual(["task-a"]);
  });

  it("skips a group with no candidate tasks", () => {
    const batches = buildSimilarBatches({
      pending: [makePending({ moduleId: "mod-empty" })],
      tasks: [makeTask()],
      modules: [makeModule()],
    });
    expect(batches).toEqual([]);
  });

  it("sends only id, title, kind and due, never notes", () => {
    const tasks = [makeTask({ notes: "secret task note" })];
    const pending = [makePending({ notes: "secret pending note" })];
    const batches = buildSimilarBatches({ pending, tasks, modules: [makeModule()] });
    const request = batches[0].request;
    expect(JSON.stringify(request)).not.toContain("secret");
    expect(request.items[0]).toEqual({
      id: "item-1",
      title: "Graph algorithms homework",
      kind: "assignment",
      due: "2027-02-19T23:59:00+08:00",
    });
    expect(request.tasks[0]).toEqual({
      id: "task-1",
      title: "PS3: Dijkstra",
      kind: "assignment",
      due: "2027-02-19T23:59:00+08:00",
    });
  });
});

describe("runSimilarCheck", () => {
  it("reports one result per item, with taskId null when unmatched", async () => {
    const batch = makeBatch(["item-1", "item-2"]);
    const post = async (): Promise<SimilarAiResponse> => ({
      matches: [{ itemId: "item-1", taskId: "task-1" }],
    });
    const results: SimilarResult[] = [];
    await runSimilarCheck([batch], {
      post,
      onResult: (batchResults) => {
        results.push(...batchResults);
      },
    });
    expect(results).toEqual([
      {
        id: "item-1",
        updatedAt: "2027-02-01T00:00:00.000Z",
        key: "key-item-1",
        taskId: "task-1",
      },
      {
        id: "item-2",
        updatedAt: "2027-02-01T00:00:00.000Z",
        key: "key-item-2",
        taskId: null,
      },
    ]);
  });

  it("skips a failed batch while other batches still report", async () => {
    const batches = [makeBatch(["item-a"]), makeBatch(["item-b"])];
    const post = vi.fn(async (req: SimilarAiRequest): Promise<SimilarAiResponse> => {
      const id = req.items[0].id;
      if (id === "item-a") throw new Error("boom");
      return { matches: [{ itemId: id, taskId: "task-1" }] };
    });
    const results: SimilarResult[] = [];
    await runSimilarCheck(batches, {
      post,
      onResult: (batchResults) => {
        results.push(...batchResults);
      },
    });
    expect(post).toHaveBeenCalledTimes(2);
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("item-b");
    expect(results[0].taskId).toBe("task-1");
  });

  it("runs at most 3 batches at a time", async () => {
    const batches = Array.from({ length: 6 }, (_, i) => makeBatch([`item-${i}`]));
    let active = 0;
    let maxActive = 0;
    const reported: string[] = [];
    const post = async (): Promise<SimilarAiResponse> => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return { matches: [] };
    };
    await runSimilarCheck(batches, {
      post,
      onResult: (batchResults) => {
        reported.push(...batchResults.map((result) => result.id));
      },
    });
    expect(maxActive).toBeLessThanOrEqual(3);
    expect(maxActive).toBe(3);
    expect(reported).toHaveLength(6);
  });
});
