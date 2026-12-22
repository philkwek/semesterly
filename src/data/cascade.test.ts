import { describe, expect, it } from "vitest";
import type { AutomationRule, Task } from "@/lib/types";
import { emptyData, type BackendData } from "./backend";
import { excludeDeletedTask, liftExclusion, recordUserEdits, dropStaleStart } from "./cascade";

const NOW = "2027-01-02T00:00:00.000Z";

const canvasTask: Task = {
  id: "t1",
  semesterId: "s1",
  moduleId: null,
  title: "Assignment 1",
  notes: "",
  kind: "assignment",
  status: "todo",
  priority: 2,
  due: "2027-01-20T15:59:59Z",
  allDay: false,
  subtasks: [],
  source: "canvas",
  sourceRef: "canvas:assignment:1",
  createdAt: NOW,
  updatedAt: NOW,
};

describe("recordUserEdits", () => {
  it("ignores an untouched due rewritten at minute precision and keeps the stored string", () => {
    const saved = recordUserEdits(canvasTask, {
      ...canvasTask,
      title: " Assignment 1 ",
      due: "2027-01-20T23:59:00+08:00",
    });
    expect(saved.due).toBe(canvasTask.due);
    expect("userEdited" in saved).toBe(false);
  });

  it("records really changed fields without duplicates or removals", () => {
    const saved = recordUserEdits(
      { ...canvasTask, userEdited: ["title"] },
      { ...canvasTask, title: "Renamed", due: null, priority: 1 },
    );
    expect(saved.userEdited).toEqual(["title", "due", "priority"]);
    expect(saved.due).toBeNull();
  });

  it("counts allDay and start changes as due", () => {
    for (const patch of [{ allDay: true }, { start: "2027-01-20T10:00:00Z" }]) {
      expect(recordUserEdits(canvasTask, { ...canvasTask, ...patch }).userEdited).toEqual(["due"]);
    }
  });

  it("compares all-day dues by calendar day", () => {
    const allDay = { ...canvasTask, allDay: true, due: new Date(2027, 0, 20, 0, 0).toISOString() };
    const saved = recordUserEdits(allDay, {
      ...allDay,
      due: new Date(2027, 0, 20, 23, 59).toISOString(),
    });
    expect(saved.due).toBe(allDay.due);
    expect(saved.userEdited).toBeUndefined();
  });

  it("leaves manual tasks alone", () => {
    const manual: Task = { ...canvasTask, source: "manual" };
    const next = { ...manual, title: "Renamed" };
    expect(recordUserEdits(manual, next)).toBe(next);
  });
});

describe("delete then restore", () => {
  it("adds and lifts a canvas sourceRef", () => {
    const data = emptyData();
    const deleted = excludeDeletedTask(canvasTask, data, NOW).settings!;
    expect(deleted.canvas.excludedRefs).toEqual(["canvas:assignment:1"]);
    const after: BackendData = { ...data, settings: deleted };
    expect(excludeDeletedTask(canvasTask, after, NOW).settings).toBeNull();
    expect(liftExclusion(canvasTask, after, NOW).settings?.canvas.excludedRefs).toEqual([]);
  });

  it("adds and lifts an automation occurrence key", () => {
    const task: Task = { ...canvasTask, source: "automation", sourceRef: "rule:r1:w3:d1" };
    const rule = { id: "r1", excludedKeys: ["w1:d1"], updatedAt: "old" } as AutomationRule;
    const data = { ...emptyData(), rules: [rule] };
    const deleted = excludeDeletedTask(task, data, NOW).rule!;
    expect(deleted.excludedKeys).toEqual(["w1:d1", "w3:d1"]);
    const restored = liftExclusion(task, { ...data, rules: [deleted] }, NOW).rule!;
    expect(restored.excludedKeys).toEqual(["w1:d1"]);
    expect(restored.updatedAt).toBe(NOW);
    expect(liftExclusion(task, emptyData(), NOW)).toEqual({ rule: null, settings: null });
  });

  it("excludes and lifts the canvasRefs of a manual task", () => {
    const task: Task = {
      ...canvasTask,
      source: "manual",
      sourceRef: null,
      canvasRefs: ["canvas:assignment:2", "canvas:event:3"],
    };
    const data = emptyData();
    const change = excludeDeletedTask(task, data, NOW);
    expect(change.rule).toBeNull();
    expect(change.settings?.canvas.excludedRefs).toEqual([
      "canvas:assignment:2",
      "canvas:event:3",
    ]);
    const after: BackendData = { ...data, settings: change.settings! };
    expect(excludeDeletedTask(task, after, NOW).settings).toBeNull();
    expect(liftExclusion(task, after, NOW).settings?.canvas.excludedRefs).toEqual([]);
  });

  it("returns both a rule change and a settings change for an automation task with canvasRefs", () => {
    const task: Task = {
      ...canvasTask,
      source: "automation",
      sourceRef: "rule:r1:w3:d1",
      canvasRefs: ["canvas:assignment:2"],
    };
    const rule = { id: "r1", excludedKeys: ["w1:d1"], updatedAt: "old" } as AutomationRule;
    const data = { ...emptyData(), rules: [rule] };
    const change = excludeDeletedTask(task, data, NOW);
    expect(change.rule?.excludedKeys).toEqual(["w1:d1", "w3:d1"]);
    expect(change.settings?.canvas.excludedRefs).toEqual(["canvas:assignment:2"]);
    const after: BackendData = {
      ...data,
      rules: [change.rule!],
      settings: change.settings!,
    };
    const lifted = liftExclusion(task, after, NOW);
    expect(lifted.rule?.excludedKeys).toEqual(["w1:d1"]);
    expect(lifted.settings?.canvas.excludedRefs).toEqual([]);
  });

  it("excludes a canvas task's own sourceRef and all its linked canvasRefs", () => {
    const task: Task = {
      ...canvasTask,
      canvasRefs: ["canvas:assignment:2", "canvas:event:3"],
    };
    const data = emptyData();
    const change = excludeDeletedTask(task, data, NOW);
    expect(change.settings?.canvas.excludedRefs).toEqual([
      "canvas:assignment:1",
      "canvas:assignment:2",
      "canvas:event:3",
    ]);
    const after: BackendData = { ...data, settings: change.settings! };
    expect(liftExclusion(task, after, NOW).settings?.canvas.excludedRefs).toEqual([]);
  });
});

describe("dropStaleStart", () => {
  const prev = {
    due: "2027-01-10T11:00:30+08:00",
    start: "2027-01-10T10:00:00+08:00",
    allDay: false,
  } as Task;
  const run = (patch: Partial<Task>) => dropStaleStart(prev, { ...prev, ...patch }, patch).start;

  it("clears the start when the due date moves", () => {
    expect(run({ due: "2027-01-12T11:00:00+08:00" })).toBeNull();
    expect(run({ due: null })).toBeNull();
  });

  it("keeps it when due is unchanged or a start is given", () => {
    expect(run({ due: "2027-01-10T03:00:00Z" })).toBe(prev.start);
    expect(run({ title: "x" })).toBe(prev.start);
    expect(run({ due: "2027-01-12T11:00:00+08:00", start: "s" })).toBe("s");
  });
});
