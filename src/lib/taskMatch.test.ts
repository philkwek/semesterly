import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/types";
import {
  createTaskMatcher,
  numbersConflict,
  titleKey,
  type MatchInput,
} from "@/lib/taskMatch";

const BASE_DUE = "2027-01-20T15:59:00+08:00";
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const MODULE = "mod-cs2040s";

function dueOffset(ms: number): string {
  return new Date(Date.parse(BASE_DUE) + ms).toISOString();
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: MODULE,
    title: "Problem Set 3",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 3,
    due: BASE_DUE,
    allDay: false,
    subtasks: [],
    source: "manual",
    sourceRef: null,
    createdAt: "2026-12-01T00:00:00+08:00",
    updatedAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

function matches(
  itemTitle: string,
  taskTitle: string,
  itemOverrides: Partial<MatchInput> = {},
  taskOverrides: Partial<MatchInput> = {},
): boolean {
  const matcher = createTaskMatcher<MatchInput>([
    { title: taskTitle, moduleId: MODULE, due: BASE_DUE, ...taskOverrides },
  ]);
  return (
    matcher({
      title: itemTitle,
      moduleId: MODULE,
      due: BASE_DUE,
      ...itemOverrides,
    }).length > 0
  );
}

describe("titleKey", () => {
  it("keeps meaningful words and extracts numbers", () => {
    expect(titleKey("PS 3")).toEqual({
      words: new Set(["problem", "set"]),
      numbers: ["3"],
    });
  });

  it("expands short forms, drops filler words and splits letter-digit tokens", () => {
    expect(titleKey("PS3").words).toEqual(new Set(["problem", "set"]));
    expect(titleKey("PS3").numbers).toEqual(["3"]);
    expect(titleKey("Problem Set 3 submission").words).toEqual(new Set(["problem", "set"]));
    expect(titleKey("Tut 05").numbers).toEqual(["5"]);
    expect(titleKey("HW 2").words).toEqual(new Set(["homework"]));
    expect(titleKey("Asgn 1 (20%)").numbers).toEqual(["1"]);
    expect(titleKey("Asgn 1 (20%)").words).toEqual(new Set(["assignment"]));
  });

  it("removes module codes and date-like text", () => {
    expect(titleKey("CS2040S Lab 4")).toEqual({
      words: new Set(["lab"]),
      numbers: ["4"],
    });
    expect(titleKey("Problem Set 3 due 15 Jan")).toEqual({
      words: new Set(["problem", "set"]),
      numbers: ["3"],
    });
  });

  it("reads roman numerals, part letters and versions", () => {
    expect(titleKey("Assignment II").numbers).toEqual(["2"]);
    expect(titleKey("Problem Set 3 Part A").numbers).toEqual(["3", "part a"]);
    expect(titleKey("Lab 3a").numbers).toEqual(["3a"]);
    expect(titleKey("Mid-term").words).toEqual(new Set(["midterm"]));
  });
});

describe("numbersConflict", () => {
  it("reports conflicting numbers", () => {
    expect(numbersConflict("Problem Set 3", "Problem Set 4")).toBe(true);
    expect(numbersConflict("PS 1", "PS 11")).toBe(true);
    expect(numbersConflict("Lab 3a", "Lab 3b")).toBe(true);
    expect(numbersConflict("Problem Set 3 Part A", "Problem Set 3 Part B")).toBe(true);
    expect(numbersConflict("v1.2", "v1.3")).toBe(true);
  });

  it("does not report a conflict when numbers agree or one side has none", () => {
    expect(numbersConflict("PS 3", "Problem Set 3")).toBe(false);
    expect(numbersConflict("Assignment II", "Assignment 2")).toBe(false);
    expect(numbersConflict("Problem Set", "Problem Set 3")).toBe(false);
    expect(numbersConflict("Lecture 3", "Lecture 3 quiz")).toBe(false);
  });
});

describe("createTaskMatcher: matches", () => {
  const matchingPairs: Array<[string, string]> = [
    ["PS3", "Problem Set 3"],
    ["PS3", "Problem Set 3 submission"],
    ["Problem Set 3", "Problem Set 3 submission"],
    ["HW 2", "Homework 2"],
    ["Tut 05", "Tutorial 5"],
    ["Asgn 1 (20%)", "Assignment 1"],
    ["CS2040S Lab 4", "Lab 4"],
    ["Lab 2", "Lab 2: Data Cleaning"],
    ["Mid-term", "Midterm"],
    ["Assignment II", "Assignment 2"],
    ["PROBLEM SET 3", "problem-set 3!"],
  ];

  for (const [a, b] of matchingPairs) {
    it(`matches ${a} and ${b}`, () => {
      expect(matches(a, b)).toBe(true);
      expect(matches(b, a)).toBe(true);
    });
  }

  it("matches done tasks", () => {
    const matcher = createTaskMatcher([
      makeTask({
        title: "Problem Set 3",
        status: "done",
        completedAt: "2027-01-10T00:00:00+08:00",
      }),
    ]);
    expect(matcher({ title: "PS 3", moduleId: MODULE, due: BASE_DUE })).toHaveLength(1);
  });

  it("matches automation and canvas tasks", () => {
    const automation = makeTask({
      id: "auto",
      title: "Problem Set 3",
      source: "automation",
      sourceRef: "rule:r:w1:d1",
    });
    const canvas = makeTask({
      id: "canvas",
      title: "Problem Set 3",
      source: "canvas",
      sourceRef: "canvas:assignment:1",
    });
    const matcher = createTaskMatcher([automation, canvas]);
    const found = matcher({ title: "PS 3", moduleId: MODULE, due: BASE_DUE });
    expect(found).toHaveLength(2);
    expect(found.map((t) => t.id).sort()).toEqual(["auto", "canvas"]);
  });
});

describe("createTaskMatcher: no match", () => {
  const nonMatchingPairs: Array<[string, string]> = [
    ["Problem Set 3", "Problem Set 4"],
    ["PS 1", "PS 11"],
    ["Problem Set", "Problem Set 3"],
    ["Lab 3a", "Lab 3b"],
    ["Problem Set 3 Part A", "Problem Set 3 Part B"],
    ["Lecture 3", "Lecture 3 quiz"],
    ["Tutorial 3", "Problem Set 3"],
    ["v1.2", "v1.3"],
    ["Worksheet v1.2", "Worksheet v1.3 update"],
  ];

  for (const [a, b] of nonMatchingPairs) {
    it(`does not match ${a} and ${b}`, () => {
      expect(matches(a, b)).toBe(false);
      expect(matches(b, a)).toBe(false);
    });
  }

  it("does not match tasks in different modules", () => {
    expect(
      matches("Problem Set 3", "Problem Set 3", { moduleId: "mod-a" }, { moduleId: "mod-b" }),
    ).toBe(false);
  });
});

describe("createTaskMatcher: due windows", () => {
  it("matches numbered same titles up to 14 days apart", () => {
    expect(matches("Problem Set 3", "Problem Set 3", { due: dueOffset(14 * DAY_MS) })).toBe(true);
    expect(matches("Problem Set 3", "Problem Set 3", { due: dueOffset(15 * DAY_MS) })).toBe(false);
  });

  it("matches unnumbered same titles up to 3 days apart", () => {
    expect(matches("Weekly quiz", "Weekly quiz", { due: dueOffset(3 * DAY_MS) })).toBe(true);
    expect(matches("Weekly quiz", "Weekly quiz", { due: dueOffset(4 * DAY_MS) })).toBe(false);
  });

  it("matches similar titles up to 36 hours apart", () => {
    expect(matches("Lab 2", "Lab 2: Data Cleaning", { due: dueOffset(36 * HOUR_MS) })).toBe(true);
    expect(matches("Lab 2", "Lab 2: Data Cleaning", { due: dueOffset(37 * HOUR_MS) })).toBe(false);
  });

  it("matches a missing due for the same title but not for a similar one", () => {
    expect(matches("Problem Set 3", "Problem Set 3", { due: null })).toBe(true);
    expect(matches("Problem Set 3", "Problem Set 3", {}, { due: null })).toBe(true);
    expect(matches("Lab 2", "Lab 2: Data Cleaning", { due: null })).toBe(false);
    expect(matches("Lab 2", "Lab 2: Data Cleaning", {}, { due: null })).toBe(false);
  });

  it("needs the same title within 36 hours when one module is null", () => {
    expect(
      matches("Problem Set 3", "Problem Set 3", {
        moduleId: null,
        due: dueOffset(36 * HOUR_MS),
      }),
    ).toBe(true);
    expect(
      matches("Problem Set 3", "Problem Set 3", {
        moduleId: null,
        due: dueOffset(37 * HOUR_MS),
      }),
    ).toBe(false);
    expect(
      matches("Lab 2", "Lab 2: Data Cleaning", {
        moduleId: null,
        due: dueOffset(HOUR_MS),
      }),
    ).toBe(false);
  });
});

describe("createTaskMatcher: ordering", () => {
  it("returns same titles before similar ones and then the closest due", () => {
    const tasks = [
      makeTask({
        id: "similar-close",
        title: "Problem Set 3 Extra",
        due: dueOffset(1 * HOUR_MS),
      }),
      makeTask({ id: "same-far", title: "PS 3", due: dueOffset(10 * DAY_MS) }),
      makeTask({
        id: "similar-far",
        title: "Problem Set 3 Extra Notes",
        due: dueOffset(30 * HOUR_MS),
      }),
      makeTask({ id: "same-close", title: "Problem Set 3", due: dueOffset(2 * DAY_MS) }),
    ];
    const matcher = createTaskMatcher(tasks);
    const found = matcher({
      title: "CS2040S Problem Set 3",
      moduleId: MODULE,
      due: BASE_DUE,
    });
    expect(found.map((t) => t.id)).toEqual([
      "same-close",
      "same-far",
      "similar-close",
      "similar-far",
    ]);
  });
});

describe("month-like words", () => {
  it("keeps the number before a word starting like a month", () => {
    expect(numbersConflict("Lab 3 Decision Trees", "Lab 4 Decision Trees")).toBe(true);
    expect(titleKey("Essay 3 December").numbers).toEqual([]);
  });
});
