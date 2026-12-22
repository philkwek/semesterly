import { describe, expect, it } from "vitest";
import { createTaskMatcher } from "@/lib/taskMatch";
import type { CanvasPendingItem, Task } from "@/lib/types";
import { defaultSelected, groupReview, similarTasksFor, type ReviewEntry } from "./canvasReview";

const NOW = new Date("2027-01-15T10:00:00+08:00");

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: "mod-1",
    title: "Problem Set 3",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 3,
    due: "2027-01-20T23:59:00+08:00",
    allDay: false,
    subtasks: [],
    source: "manual",
    createdAt: "2026-12-01T00:00:00+08:00",
    updatedAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeItem(overrides: Partial<CanvasPendingItem> = {}): CanvasPendingItem {
  return {
    id: "item-1",
    ref: "canvas:assignment:1",
    courseId: 1,
    semesterId: "sem-1",
    moduleId: "mod-1",
    title: "Problem Set 3",
    notes: "",
    kind: "assignment",
    priority: 3,
    due: "2027-01-20T23:59:00+08:00",
    allDay: false,
    submitted: false,
    createdAt: "2026-12-01T00:00:00+08:00",
    updatedAt: "2027-01-10T00:00:00+08:00",
    ...overrides,
  };
}

function byId(tasks: Task[]): Map<string, Task> {
  return new Map(tasks.map((task) => [task.id, task]));
}

describe("similarTasksFor", () => {
  it("prefers a rule match over the AI match", () => {
    const ruleTask = makeTask({ id: "rule", title: "Problem Set 3" });
    const aiTask = makeTask({ id: "ai", title: "Dijkstra assignment" });
    const item = makeItem({
      title: "Problem Set 3",
      similar: { key: "k", taskId: "ai" },
    });
    const matcher = createTaskMatcher([ruleTask, aiTask]);

    expect(similarTasksFor(item, matcher, byId([ruleTask, aiTask])).map((t) => t.id)).toEqual([
      "rule",
    ]);
  });

  it("returns the AI match when there is no rule match and it is valid", () => {
    const aiTask = makeTask({ id: "ai", title: "Dijkstra assignment" });
    const item = makeItem({
      title: "Graph algorithms homework",
      moduleId: null,
      due: null,
      similar: { key: "k", taskId: "ai" },
    });
    const matcher = createTaskMatcher([aiTask]);

    expect(similarTasksFor(item, matcher, byId([aiTask])).map((t) => t.id)).toEqual(["ai"]);
  });

  it("drops the AI match when the task is gone", () => {
    const matcher = createTaskMatcher<Task>([]);
    const item = makeItem({ similar: { key: "k", taskId: "gone" } });

    expect(similarTasksFor(item, matcher, new Map())).toEqual([]);
  });

  it("drops the AI match when the task is in another semester", () => {
    const aiTask = makeTask({ id: "ai", title: "Dijkstra assignment", semesterId: "sem-2" });
    const matcher = createTaskMatcher<Task>([]);
    const item = makeItem({
      title: "Graph algorithms homework",
      similar: { key: "k", taskId: "ai" },
    });

    expect(similarTasksFor(item, matcher, byId([aiTask]))).toEqual([]);
  });

  it("drops the AI match when the task is in another module", () => {
    const aiTask = makeTask({ id: "ai", title: "Dijkstra assignment", moduleId: "mod-2" });
    const matcher = createTaskMatcher<Task>([]);
    const item = makeItem({
      title: "Graph algorithms homework",
      moduleId: "mod-1",
      similar: { key: "k", taskId: "ai" },
    });

    expect(similarTasksFor(item, matcher, byId([aiTask]))).toEqual([]);
  });

  it("drops the AI match when the numbers in the titles conflict", () => {
    const aiTask = makeTask({ id: "ai", title: "Problem Set 4" });
    const matcher = createTaskMatcher<Task>([]);
    const item = makeItem({
      title: "Problem Set 3",
      similar: { key: "k", taskId: "ai" },
    });

    expect(similarTasksFor(item, matcher, byId([aiTask]))).toEqual([]);
  });

  it("returns nothing without an AI match", () => {
    const matcher = createTaskMatcher<Task>([]);
    expect(similarTasksFor(makeItem(), matcher, new Map())).toEqual([]);
    expect(
      similarTasksFor(makeItem({ similar: { key: "k", taskId: null } }), matcher, new Map()),
    ).toEqual([]);
  });
});

describe("groupReview", () => {
  it("splits flagged, upcoming and past items and sorts each by due", () => {
    const task = makeTask({ id: "task-1" });
    const flaggedLate: ReviewEntry = {
      item: makeItem({ id: "flagged-late", title: "Graph homework", due: "2027-01-22T10:00:00+08:00" }),
      similar: [task],
    };
    const flaggedEarly: ReviewEntry = {
      item: makeItem({ id: "flagged-early", title: "Graph homework", due: "2027-01-18T10:00:00+08:00" }),
      similar: [task],
    };
    const submittedFuture: ReviewEntry = {
      item: makeItem({ id: "submitted", submitted: true, due: "2027-01-25T10:00:00+08:00" }),
      similar: [],
    };
    const pastDue: ReviewEntry = {
      item: makeItem({ id: "past", due: "2027-01-10T10:00:00+08:00" }),
      similar: [],
    };
    const upcomingUndated: ReviewEntry = {
      item: makeItem({ id: "undated", due: null }),
      similar: [],
    };
    const upcomingLate: ReviewEntry = {
      item: makeItem({ id: "upcoming-late", due: "2027-01-21T10:00:00+08:00" }),
      similar: [],
    };
    const upcomingSoon: ReviewEntry = {
      item: makeItem({ id: "upcoming-soon", due: "2027-01-16T10:00:00+08:00" }),
      similar: [],
    };

    const groups = groupReview(
      [
        upcomingUndated,
        flaggedLate,
        submittedFuture,
        upcomingLate,
        flaggedEarly,
        pastDue,
        upcomingSoon,
      ],
      NOW,
    );

    expect(groups.flagged.map((entry) => entry.item.id)).toEqual([
      "flagged-early",
      "flagged-late",
    ]);
    expect(groups.upcoming.map((entry) => entry.item.id)).toEqual([
      "upcoming-soon",
      "upcoming-late",
      "undated",
    ]);
    expect(groups.past.map((entry) => entry.item.id)).toEqual(["past", "submitted"]);
  });

  it("keeps a future-dated submitted item out of upcoming", () => {
    const entry: ReviewEntry = {
      item: makeItem({ submitted: true, due: "2027-02-01T10:00:00+08:00" }),
      similar: [],
    };
    const groups = groupReview([entry], NOW);
    expect(groups.upcoming).toHaveLength(0);
    expect(groups.past).toHaveLength(1);
  });
});

describe("defaultSelected", () => {
  it("selects upcoming and undated items, not past or submitted ones", () => {
    expect(defaultSelected(makeItem({ due: "2027-01-20T10:00:00+08:00" }), NOW)).toBe(true);
    expect(defaultSelected(makeItem({ due: null }), NOW)).toBe(true);
    expect(defaultSelected(makeItem({ due: "2027-01-10T10:00:00+08:00" }), NOW)).toBe(false);
    expect(
      defaultSelected(makeItem({ submitted: true, due: "2027-01-20T10:00:00+08:00" }), NOW),
    ).toBe(false);
  });
});
