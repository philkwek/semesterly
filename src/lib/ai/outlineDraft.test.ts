import { describe, expect, it } from "vitest";
import type { AiSemesterContext, DateRef, OutlineItem } from "@/lib/ai/contract";
import { toAiSemesterContext } from "@/lib/ai/dateRef";
import { buildOutlineDrafts, draftToNewTask } from "@/lib/ai/outlineDraft";
import type { OutlineDraft } from "@/lib/ai/outlineDraft";
import { combineDateTime } from "@/lib/dates";
import type { Module, Semester, Task, TaskKind } from "@/lib/types";

function makeSem(overrides: Partial<Semester> = {}): Semester {
  return {
    id: "sem-1",
    name: "AY26/27 Sem 2",
    school: "NUS",
    startDate: "2027-01-11", // Monday
    teachingWeeks: 13,
    recessAfterWeek: 6,
    hasReadingWeek: true,
    examWeeks: 2,
    acadYear: "2026-2027",
    semesterNo: 2,
    createdAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

const nus: AiSemesterContext = toAiSemesterContext(makeSem());

const testModule: Module = {
  id: "mod-cs2040s",
  semesterId: "sem-1",
  code: "CS2040S",
  name: "Data Structures and Algorithms",
  color: "blue",
  archived: false,
  createdAt: "2026-12-01T00:00:00+08:00",
};

const otherModule: Module = {
  ...testModule,
  id: "mod-ma1521",
  code: "MA1521",
  name: "Calculus for Computing",
};

// Friday 15 Jan 2027, 14:00 local (SGT).
const NOW = new Date(2027, 0, 15, 14, 0);

const at = (date: string, time = "23:59") => combineDateTime(date, time);

function makeItem(overrides: Partial<OutlineItem> = {}): OutlineItem {
  return {
    title: "Problem Set 3",
    kind: "assignment",
    weightPercent: 15,
    date: { type: "teachingWeek", week: 3, day: 5, time: "23:59" },
    sourceQuote: "Problem Set 3 (15%) due end of Week 3",
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: testModule.id,
    title: "Problem Set 3",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 3,
    due: null,
    allDay: false,
    subtasks: [],
    source: "manual",
    createdAt: "2026-12-01T00:00:00+08:00",
    updatedAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

function build(
  items: OutlineItem[],
  tasks: Task[] = [],
  now: Date = NOW,
): OutlineDraft[] {
  return buildOutlineDrafts(items, { semester: nus, module: testModule, tasks, now });
}

describe("buildOutlineDrafts: basic mapping", () => {
  it("maps an item's fields, resolves its date and builds the sourceRef", () => {
    const drafts = build([makeItem()]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toEqual({
      key: "ai:outline:mod-cs2040s:problem-set-3",
      title: "Problem Set 3",
      kind: "assignment",
      priority: 2,
      due: at("2027-01-29", "23:59"), // teaching week 3 Friday
      allDay: false,
      weightPercent: 15,
      sourceQuote: "Problem Set 3 (15%) due end of Week 3",
      notes: "Worth 15% of the grade.",
      sourceRef: "ai:outline:mod-cs2040s:problem-set-3",
      duplicateOfTaskId: null,
      selected: true,
    });
  });

  it("leaves deadlines that have already passed unticked", () => {
    const later = new Date(2027, 1, 1, 9, 0); // after week 3 Friday
    const drafts = build([makeItem()], [], later);
    expect(drafts[0].due).toBe(at("2027-01-29", "23:59"));
    expect(drafts[0].selected).toBe(false);
  });

  it("marks an undated draft unselected and resolves unknown dates to null", () => {
    const drafts = build([makeItem({ date: { type: "unknown" } })]);
    expect(drafts[0].due).toBeNull();
    expect(drafts[0].allDay).toBe(false);
    expect(drafts[0].selected).toBe(false);
    expect(drafts[0].priority).toBe(2);
  });

  it("resolves teaching-week dates without a time as all-day 23:59", () => {
    const ref: DateRef = { type: "teachingWeek", week: 6, day: 5 };
    const drafts = build([makeItem({ date: ref })]);
    expect(drafts[0].due).toBe(at("2027-02-19"));
    expect(drafts[0].allDay).toBe(true);
  });

  it("resolves recess, reading and exam special dates", () => {
    const drafts = build([
      makeItem({ title: "Recess review", date: { type: "special", period: "recess", day: 4 } }),
      makeItem({ title: "Reading prep", date: { type: "special", period: "reading", day: 1 } }),
      makeItem({
        title: "Final exam",
        kind: "exam",
        weightPercent: 40,
        date: { type: "special", period: "exam", weekOffset: 1, day: 3, time: "09:00" },
      }),
    ]);
    const byTitle = new Map(drafts.map((d) => [d.title, d]));
    expect(byTitle.get("Recess review")?.due).toBe(at("2027-02-25"));
    expect(byTitle.get("Recess review")?.allDay).toBe(true);
    expect(byTitle.get("Reading prep")?.due).toBe(at("2027-04-19"));
    expect(byTitle.get("Final exam")?.due).toBe(at("2027-05-05", "09:00"));
    expect(byTitle.get("Final exam")?.allDay).toBe(false);
  });

  it("resolves relative dates against the supplied now", () => {
    const drafts = build([
      makeItem({ title: "Tomorrow task", date: { type: "relative", days: 1 } }),
      makeItem({
        title: "Timed task",
        date: { type: "relative", days: 2, time: "10:30" },
      }),
    ]);
    const byTitle = new Map(drafts.map((d) => [d.title, d]));
    expect(byTitle.get("Tomorrow task")?.due).toBe(at("2027-01-16"));
    expect(byTitle.get("Tomorrow task")?.allDay).toBe(true);
    expect(byTitle.get("Timed task")?.due).toBe(at("2027-01-17", "10:30"));
    expect(byTitle.get("Timed task")?.allDay).toBe(false);
  });
});

describe("buildOutlineDrafts: priority", () => {
  function priorityOf(kind: TaskKind, weightPercent: number | null): number {
    const [draft] = build([
      makeItem({ kind, weightPercent, date: { type: "absolute", date: "2027-02-01" } }),
    ]);
    return draft.priority;
  }

  it("uses weight thresholds 20 and 10", () => {
    expect(priorityOf("assignment", 100)).toBe(1);
    expect(priorityOf("assignment", 20)).toBe(1);
    expect(priorityOf("assignment", 19.5)).toBe(2);
    expect(priorityOf("assignment", 10)).toBe(2);
    expect(priorityOf("assignment", 9.5)).toBe(3);
    expect(priorityOf("assignment", 1)).toBe(3);
  });

  it("gives exams with no weight priority 2, everything else without weight priority 3", () => {
    expect(priorityOf("exam", null)).toBe(2);
    expect(priorityOf("exam", 5)).toBe(3);
    expect(priorityOf("assignment", null)).toBe(3);
    expect(priorityOf("quiz", null)).toBe(3);
    expect(priorityOf("todo", null)).toBe(3);
  });
});

describe("buildOutlineDrafts: notes", () => {
  it("formats the weight without a trailing .0", () => {
    const drafts = build([
      makeItem({ title: "A", weightPercent: 20, date: { type: "absolute", date: "2027-02-01" } }),
      makeItem({ title: "B", weightPercent: 12.5, date: { type: "absolute", date: "2027-02-02" } }),
      makeItem({ title: "C", weightPercent: null, date: { type: "absolute", date: "2027-02-03" } }),
    ]);
    const byTitle = new Map(drafts.map((d) => [d.title, d]));
    expect(byTitle.get("A")?.notes).toBe("Worth 20% of the grade.");
    expect(byTitle.get("B")?.notes).toBe("Worth 12.5% of the grade.");
    expect(byTitle.get("C")?.notes).toBe("");
  });
});

describe("buildOutlineDrafts: slug and sourceRef", () => {
  it("lowercases, collapses non-alphanumerics and trims dashes", () => {
    const [draft] = build([
      makeItem({ title: "  CS2040S: PS #3 (Draft)!!  ", date: { type: "absolute", date: "2027-02-01" } }),
    ]);
    expect(draft.sourceRef).toBe("ai:outline:mod-cs2040s:cs2040s-ps-3-draft");
    expect(draft.key).toBe(draft.sourceRef);
  });

  it("caps the slug at 60 characters without a trailing dash", () => {
    const longTitle = "A".repeat(59) + " " + "B".repeat(20);
    const [draft] = build([
      makeItem({ title: longTitle, date: { type: "absolute", date: "2027-02-01" } }),
    ]);
    const slug = draft.sourceRef.replace("ai:outline:mod-cs2040s:", "");
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug).toBe("a".repeat(59));
  });

  it("suffixes repeated slugs within a batch with -2, -3 and keeps distinct modules apart", () => {
    const items = [
      makeItem({ title: "Weekly Quiz" }),
      makeItem({ title: "weekly quiz!" }),
      makeItem({ title: "Weekly  Quiz" }),
    ];
    const drafts = build(items);
    expect(drafts.map((d) => d.sourceRef)).toEqual([
      "ai:outline:mod-cs2040s:weekly-quiz",
      "ai:outline:mod-cs2040s:weekly-quiz-2",
      "ai:outline:mod-cs2040s:weekly-quiz-3",
    ]);
    expect(drafts.map((d) => d.key)).toEqual(drafts.map((d) => d.sourceRef));
  });

  it("uses the module id in the sourceRef", () => {
    const [draft] = buildOutlineDrafts([makeItem()], {
      semester: nus,
      module: otherModule,
      tasks: [],
      now: NOW,
    });
    expect(draft.sourceRef).toBe("ai:outline:mod-ma1521:problem-set-3");
  });
});

describe("buildOutlineDrafts: duplicate detection", () => {
  it("matches an existing task by sourceRef regardless of title or due", () => {
    const existing = makeTask({
      id: "task-existing",
      title: "Something else entirely",
      due: at("2027-03-01"),
      sourceRef: "ai:outline:mod-cs2040s:problem-set-3",
    });
    const [draft] = build([makeItem()], [existing]);
    expect(draft.duplicateOfTaskId).toBe("task-existing");
    expect(draft.selected).toBe(false);
  });

  it("matches normalised equal titles when both dues are null", () => {
    const item = makeItem({ title: "Problem Set 3", date: { type: "unknown" } });
    const existing = makeTask({ id: "task-dup", title: "problem-set 3!!", due: null });
    const [draft] = build([item], [existing]);
    expect(draft.duplicateOfTaskId).toBe("task-dup");
    expect(draft.selected).toBe(false);
  });

  it("matches equal short titles too", () => {
    const item = makeItem({ title: "Quiz", date: { type: "unknown" } });
    const existing = makeTask({ id: "task-quiz", title: "QUIZ!", due: null });
    const [draft] = build([item], [existing]);
    expect(draft.duplicateOfTaskId).toBe("task-quiz");
  });

  it("matches containment when the shorter normalised title is at least 6 chars", () => {
    const existing = makeTask({
      id: "task-long",
      title: "Problem Set 3 (Late Submission)",
      due: at("2027-01-29", "23:59"),
    });
    const [draft] = build([makeItem()], [existing]);
    expect(draft.duplicateOfTaskId).toBe("task-long");
  });

  it("does not match containment when the shorter title is under 6 chars", () => {
    const item = makeItem({
      title: "Quiz 2",
      kind: "quiz",
      date: { type: "absolute", date: "2027-02-01" },
    });
    const existing = makeTask({ id: "task-short", title: "Quiz", due: at("2027-02-01") });
    const [draft] = build([item], [existing]);
    expect(draft.duplicateOfTaskId).toBeNull();
    expect(draft.selected).toBe(true);
  });

  it("requires dues within 36 hours when both are present", () => {
    const item = makeItem({
      title: "Problem Set 3",
      date: { type: "absolute", date: "2027-02-01", time: "10:00" },
    });
    const within = makeTask({
      id: "task-within",
      title: "Problem Set 3",
      due: at("2027-02-02", "21:59"), // 35h59m later
    });
    const outside = makeTask({
      id: "task-outside",
      title: "Problem Set 3",
      due: at("2027-02-02", "22:01"), // 36h01m later
    });
    expect(build([item], [within])[0].duplicateOfTaskId).toBe("task-within");
    expect(build([item], [outside])[0].duplicateOfTaskId).toBeNull();
  });

  it("does not match when only one due is null", () => {
    const existing = makeTask({ id: "task-null", title: "Problem Set 3", due: null });
    const [draft] = build([makeItem()], [existing]);
    expect(draft.duplicateOfTaskId).toBeNull();
  });

  it("ignores tasks belonging to another module", () => {
    const existing = makeTask({
      id: "task-other",
      moduleId: otherModule.id,
      title: "Problem Set 3",
      due: at("2027-01-29", "23:59"),
    });
    const [draft] = build([makeItem()], [existing]);
    expect(draft.duplicateOfTaskId).toBeNull();
  });

  it("ignores existing tasks whose moduleId is null", () => {
    const existing = makeTask({
      id: "task-unassigned",
      moduleId: null,
      title: "Problem Set 3",
      due: at("2027-01-29", "23:59"),
    });
    const [draft] = build([makeItem()], [existing]);
    expect(draft.duplicateOfTaskId).toBeNull();
  });

  it("returns the first matching task when several match", () => {
    const first = makeTask({ id: "task-first", title: "Problem Set 3", due: at("2027-01-29", "23:59") });
    const second = makeTask({ id: "task-second", title: "Problem Set 3", due: at("2027-01-29", "23:59") });
    const [draft] = build([makeItem()], [first, second]);
    expect(draft.duplicateOfTaskId).toBe("task-first");
  });
});

describe("buildOutlineDrafts: sorting", () => {
  it("sorts by due ascending, null dues last, and is stable for ties", () => {
    const items = [
      makeItem({ title: "Undated A", date: { type: "unknown" } }),
      makeItem({ title: "Later", date: { type: "absolute", date: "2027-02-10" } }),
      makeItem({ title: "Undated B", date: { type: "unknown" } }),
      makeItem({ title: "Same due A", date: { type: "absolute", date: "2027-02-01" } }),
      makeItem({ title: "Same due B", date: { type: "absolute", date: "2027-02-01" } }),
      makeItem({ title: "Earliest", date: { type: "absolute", date: "2027-01-20" } }),
    ];
    const drafts = build(items);
    expect(drafts.map((d) => d.title)).toEqual([
      "Earliest",
      "Same due A",
      "Same due B",
      "Later",
      "Undated A",
      "Undated B",
    ]);
  });

  it("assigns slug suffixes in input order before sorting", () => {
    const items = [
      makeItem({ title: "Quiz", date: { type: "absolute", date: "2027-02-10" } }),
      makeItem({ title: "Quiz", date: { type: "absolute", date: "2027-02-01" } }),
    ];
    const drafts = build(items);
    expect(drafts.map((d) => d.sourceRef)).toEqual([
      "ai:outline:mod-cs2040s:quiz-2",
      "ai:outline:mod-cs2040s:quiz",
    ]);
  });

  it("keeps distinct slugs for non-ASCII titles and does not match Assignment 1 to Assignment 10", () => {
    const existing = [makeTask({ id: "t-1", title: "Assignment 1", due: null })];
    const items = [
      makeItem({ title: "Assignment 10", date: { type: "unknown" } }),
      makeItem({ title: "作业一", date: { type: "unknown" } }),
    ];
    const drafts = build(items, existing);
    expect(drafts[0].duplicateOfTaskId).toBeNull();
    expect(drafts[1].sourceRef).toBe("ai:outline:mod-cs2040s:作业一");
  });
});

describe("draftToNewTask", () => {
  it("builds a manual todo task from a draft", () => {
    const [draft] = build([makeItem()]);
    expect(draftToNewTask(draft, { semesterId: "sem-1", moduleId: "mod-cs2040s" })).toEqual({
      semesterId: "sem-1",
      moduleId: "mod-cs2040s",
      title: "Problem Set 3",
      notes: "Worth 15% of the grade.",
      kind: "assignment",
      status: "todo",
      priority: 2,
      due: at("2027-01-29", "23:59"),
      allDay: false,
      start: null,
      focusDate: null,
      subtasks: [],
      source: "manual",
      sourceRef: "ai:outline:mod-cs2040s:problem-set-3",
      completedAt: null,
    });
  });

  it("uses the module id from the context, not the sourceRef", () => {
    const [draft] = build([makeItem({ kind: "exam", weightPercent: null })]);
    const task = draftToNewTask(draft, { semesterId: "sem-2", moduleId: "mod-other" });
    expect(task.semesterId).toBe("sem-2");
    expect(task.moduleId).toBe("mod-other");
    expect(task.kind).toBe("exam");
    expect(task.priority).toBe(2);
    expect(task.notes).toBe("");
  });
});
