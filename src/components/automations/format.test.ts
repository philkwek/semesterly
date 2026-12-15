import { describe, expect, it } from "vitest";
import type { Module, Semester, Task, Weekday } from "@/lib/types";
import {
  buildOccurrences,
  findDuplicateRuleTaskIds,
  formatDays,
  formatRuleChangeToast,
  formatWeeks,
  normalizeSortedDays,
  normalizeSortedWeeks,
  previewRuleTitles,
  ruleExampleTitle,
  ruleTaskStats,
  scheduleSummary,
  summarizeRuleChanges,
} from "./format";

const sem: Semester = {
  id: "sem-1",
  name: "AY26/27 Sem 2",
  school: "NUS",
  startDate: "2027-01-11",
  teachingWeeks: 13,
  recessAfterWeek: 6,
  hasReadingWeek: true,
  examWeeks: 2,
  createdAt: "2026-12-01T00:00:00+08:00",
};

const mod: Module = {
  id: "mod-1",
  semesterId: sem.id,
  code: "CS2040S",
  name: "Data Structures and Algorithms",
  color: "blue",
  archived: false,
  createdAt: "2026-12-01T00:00:00+08:00",
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: sem.id,
    moduleId: mod.id,
    title: "CS2040S Lecture 1",
    notes: "",
    kind: "lecture",
    status: "todo",
    priority: 3,
    due: "2027-01-12T23:59:00+08:00",
    allDay: false,
    subtasks: [],
    source: "automation",
    sourceRef: "rule:rule-1:w1:d1",
    createdAt: "2026-12-20T00:00:00+08:00",
    updatedAt: "2026-12-20T00:00:00+08:00",
    ...overrides,
  };
}

describe("week and day normalisation", () => {
  it("dedupes, sorts and filters invalid weeks", () => {
    expect(normalizeSortedWeeks([3, 1, 2, 2, 0, -1, 1.5, 4])).toEqual([1, 2, 3, 4]);
  });

  it("dedupes, sorts and filters invalid days", () => {
    expect(normalizeSortedDays([5, 1, 3, 3] as Weekday[])).toEqual([1, 3, 5]);
    expect(normalizeSortedDays([0, 8, 2] as unknown as Weekday[])).toEqual([2]);
  });
});

describe("formatWeeks", () => {
  it("formats a full semester as a range", () => {
    const all = Array.from({ length: 13 }, (_, i) => i + 1);
    expect(formatWeeks(all)).toBe("Weeks 1–13");
  });

  it("formats scattered weeks as a list", () => {
    expect(formatWeeks([6, 2, 4])).toBe("Weeks 2, 4, 6");
  });

  it("formats a single week in singular", () => {
    expect(formatWeeks([5])).toBe("Week 5");
  });

  it("formats pairs and mixed runs", () => {
    expect(formatWeeks([2, 1])).toBe("Weeks 1, 2");
    expect(formatWeeks([1, 2, 3])).toBe("Weeks 1–3");
    expect(formatWeeks([1, 3, 4, 5, 9, 11, 12])).toBe("Weeks 1, 3–5, 9, 11, 12");
  });

  it("handles empty lists", () => {
    expect(formatWeeks([])).toBe("No weeks");
  });
});

describe("formatDays + scheduleSummary", () => {
  it("formats single, pair and many days", () => {
    expect(formatDays([1])).toBe("Mon");
    expect(formatDays([4, 1])).toBe("Mon & Thu");
    expect(formatDays([5, 1, 3])).toBe("Mon, Wed & Fri");
    expect(formatDays([])).toBe("No days");
  });

  it("builds the schedule summary", () => {
    const weeks = Array.from({ length: 13 }, (_, i) => i + 1);
    expect(scheduleSummary({ days: [1, 4], dueTime: "23:59", weeks })).toBe(
      "Every Mon & Thu · 23:59 · Weeks 1–13",
    );
    expect(scheduleSummary({ days: [], dueTime: "09:00", weeks: [2, 4, 6] })).toBe(
      "No days · 09:00 · Weeks 2, 4, 6",
    );
  });
});

describe("buildOccurrences + previewRuleTitles", () => {
  it("orders occurrences by date across weeks and days, skipping recess", () => {
    const occurrences = buildOccurrences(sem, [6, 7], [1, 5]);
    expect(occurrences.map((o) => o.key)).toEqual([
      "w6:d1",
      "w6:d5",
      "w7:d1",
      "w7:d5",
    ]);
    // week 6 Mon = 15 Feb, week 7 Mon = 1 Mar (recess week in between)
    expect(occurrences.map((o) => o.date.getDate() + "/" + (o.date.getMonth() + 1))).toEqual([
      "15/2",
      "19/2",
      "1/3",
      "5/3",
    ]);
  });

  it("skips excluded keys and out-of-range weeks", () => {
    const occurrences = buildOccurrences(sem, [0, 1, 14], [1], ["w1:d1"]);
    expect(occurrences).toEqual([]);
  });

  it("renders the first three titles with dates and counters", () => {
    const preview = previewRuleTitles(
      "{code} Lecture {week} ({n})",
      sem,
      mod,
      [1, 2, 3],
      [1],
    );
    expect(preview).toHaveLength(3);
    expect(preview.map((p) => p.title)).toEqual([
      "CS2040S Lecture 1 (1)",
      "CS2040S Lecture 2 (2)",
      "CS2040S Lecture 3 (3)",
    ]);
    expect(preview[0].date.getDate()).toBe(11);
    expect(preview[1].date.getDate()).toBe(18);
  });
});

describe("ruleExampleTitle", () => {
  it("renders week 1 using the first selected day", () => {
    expect(
      ruleExampleTitle(sem, { titleTemplate: "{code} Tutorial {week} prep", days: [3, 1] }, mod),
    ).toBe("CS2040S Tutorial 1 prep");
  });

  it("handles a missing module", () => {
    expect(
      ruleExampleTitle(sem, { titleTemplate: "{code} Reading {week}", days: [1] }, null),
    ).toBe("Reading 1");
  });
});

describe("ruleTaskStats", () => {
  it("counts only tasks belonging to the rule", () => {
    const tasks = [
      makeTask({ id: "a", sourceRef: "rule:rule-1:w1:d1" }),
      makeTask({ id: "b", sourceRef: "rule:rule-1:w2:d1", status: "done" }),
      makeTask({ id: "c", sourceRef: "rule:rule-10:w1:d1" }),
      makeTask({ id: "d", sourceRef: "rule:rule-2:w1:d1", status: "done" }),
      makeTask({ id: "e", sourceRef: null, source: "manual" }),
    ];
    expect(ruleTaskStats("rule-1", tasks)).toEqual({ total: 2, done: 1, open: 1 });
  });
});

describe("findDuplicateRuleTaskIds", () => {
  it("returns nothing when every sourceRef is unique", () => {
    const tasks = [
      makeTask({ id: "a", sourceRef: "rule:rule-1:w1:d1" }),
      makeTask({ id: "b", sourceRef: "rule:rule-1:w2:d1" }),
      makeTask({ id: "c", sourceRef: "canvas:assignment:1", source: "canvas" }),
      makeTask({ id: "d", sourceRef: null, source: "manual" }),
    ];
    expect(findDuplicateRuleTaskIds(tasks)).toEqual([]);
  });

  it("keeps the first duplicate and drops the rest", () => {
    const tasks = [
      makeTask({ id: "a", sourceRef: "rule:rule-1:w1:d1" }),
      makeTask({ id: "b", sourceRef: "rule:rule-1:w1:d1" }),
      makeTask({ id: "c", sourceRef: "rule:rule-1:w1:d1" }),
    ];
    expect(findDuplicateRuleTaskIds(tasks)).toEqual(["b", "c"]);
  });

  it("prefers keeping a completed duplicate", () => {
    const tasks = [
      makeTask({ id: "a", sourceRef: "rule:rule-1:w1:d1", status: "todo" }),
      makeTask({ id: "b", sourceRef: "rule:rule-1:w1:d1", status: "done" }),
      makeTask({ id: "c", sourceRef: "rule:rule-1:w1:d1", status: "todo" }),
    ];
    expect(findDuplicateRuleTaskIds(tasks)).toEqual(["a", "c"]);
  });
});

describe("summarizeRuleChanges + formatRuleChangeToast", () => {
  it("distinguishes created and updated tasks", () => {
    const existing = [makeTask({ id: "existing" })];
    const upserts = [makeTask({ id: "existing" }), makeTask({ id: "fresh" })];
    expect(summarizeRuleChanges(existing, upserts, ["gone"])).toEqual({
      created: 1,
      updated: 1,
      deleted: 1,
    });
  });

  it("formats toast copy", () => {
    expect(formatRuleChangeToast({ created: 13, updated: 0, deleted: 0 })).toBe(
      "Created 13 tasks",
    );
    expect(formatRuleChangeToast({ created: 1, updated: 0, deleted: 0 })).toBe("Created 1 task");
    expect(formatRuleChangeToast({ created: 0, updated: 2, deleted: 0 })).toBe("Updated 2 tasks");
    expect(formatRuleChangeToast({ created: 0, updated: 0, deleted: 1 })).toBe("Removed 1 task");
    expect(formatRuleChangeToast({ created: 3, updated: 0, deleted: 2 })).toBe(
      "Created 3 tasks, removed 2 tasks",
    );
    expect(formatRuleChangeToast({ created: 0, updated: 0, deleted: 0 })).toBeNull();
  });
});
