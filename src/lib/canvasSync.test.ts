import { describe, expect, it } from "vitest";
import type {
  CanvasAssignmentDTO,
  CanvasCourseDTO,
  CanvasEventDTO,
  CanvasSyncResponse,
  Module,
  Task,
} from "@/lib/types";
import { extractModuleCode, matchCourseToModule, mergeCanvas } from "@/lib/canvasSync";

const NOW = new Date("2027-01-15T10:00:00+08:00");
const NOW_ISO = NOW.toISOString();

function makeModule(overrides: Partial<Module> & { id: string; code: string }): Module {
  return {
    semesterId: "sem-1",
    name: `${overrides.code} module`,
    color: "blue",
    archived: false,
    createdAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

const modules: Module[] = [
  makeModule({ id: "mod-cs2040s", code: "CS2040S", canvasCourseId: 101 }),
  makeModule({ id: "mod-ma1521", code: "MA1521" }),
  makeModule({ id: "mod-it2900", code: "IT2900" }),
];

const courses: CanvasCourseDTO[] = [
  { id: 101, name: "Data Structures and Algorithms", courseCode: "CS2040S", moduleCode: "CS2040S" },
  { id: 202, name: "Calculus for Computing", courseCode: "MA1521", moduleCode: "MA1521" },
  { id: 303, name: "Communication", courseCode: "ES2660", moduleCode: "ES2660" },
];

const assignments: CanvasAssignmentDTO[] = [
  {
    id: 1001,
    courseId: 101,
    name: "Problem Set 1",
    description: "Solve all questions.",
    dueAt: "2027-01-20T15:59:00.000Z",
    pointsPossible: 100,
    htmlUrl: "https://canvas.nus.edu.sg/courses/101/assignments/1001",
    submitted: false,
    kind: "assignment",
  },
  {
    id: 1002,
    courseId: 101,
    name: "Quiz 1",
    description: "",
    dueAt: "2027-01-25T02:00:00.000Z",
    pointsPossible: 20,
    htmlUrl: "https://canvas.nus.edu.sg/courses/101/assignments/1002",
    submitted: true,
    kind: "quiz",
  },
  {
    id: 1003,
    courseId: 202,
    name: "Undated Homework",
    description: "Do it whenever.",
    dueAt: null,
    pointsPossible: null,
    htmlUrl: "https://canvas.nus.edu.sg/courses/202/assignments/1003",
    submitted: false,
    kind: "discussion",
  },
  {
    id: 1004,
    courseId: 303,
    name: "Orphan Assignment",
    description: "",
    dueAt: "2027-02-01T15:59:00.000Z",
    pointsPossible: 10,
    htmlUrl: "https://canvas.nus.edu.sg/courses/303/assignments/1004",
    submitted: false,
    kind: "assignment",
  },
];

const events: CanvasEventDTO[] = [
  {
    id: "evt-1",
    courseId: 101,
    title: "Midterm Review Session",
    startAt: "2027-02-01T10:00:00+08:00",
    endAt: "2027-02-01T12:00:00+08:00",
    allDay: false,
    htmlUrl: "https://canvas.nus.edu.sg/courses/101/calendar_events/evt-1",
  },
  {
    id: "evt-2",
    courseId: null,
    title: "Public Holiday",
    startAt: "2027-02-08T00:00:00+08:00",
    endAt: null,
    allDay: true,
    htmlUrl: "https://canvas.nus.edu.sg/calendar_events/evt-2",
  },
];

function makeResponse(overrides: Partial<CanvasSyncResponse> = {}): CanvasSyncResponse {
  return {
    courses,
    assignments,
    events,
    fetchedAt: "2027-01-15T10:00:00+08:00",
    ...overrides,
  };
}

function baseCtx(tasks: Task[] = [], overrides: Partial<Parameters<typeof mergeCanvas>[1]> = {}) {
  return {
    semesterId: "sem-1",
    modules,
    tasks,
    includeEvents: true,
    now: NOW,
    ...overrides,
  };
}

function taskByRef(tasks: Task[], ref: string): Task {
  const task = tasks.find((t) => t.sourceRef === ref);
  if (!task) throw new Error(`Task not found for ${ref}`);
  return task;
}

describe("extractModuleCode", () => {
  const cases: Array<[string, string | null]> = [
    ["CS2040S Data Structures", "CS2040S"],
    ["GEN2050Y", "GEN2050Y"],
    ["IT2900 Programming", "IT2900"],
    ["MA1521 Calculus", "MA1521"],
    ["ES2660 Communication", "ES2660"],
    ["CS1101S Programming Methodology", "CS1101S"],
    ["ACC1701X Accounting", "ACC1701X"],
    ["SC1003 Intro", "SC1003"],
    ["COR-IS1702 Computational Thinking", "COR-IS1702"],
    ["cs2040s", "CS2040S"],
    ["Course: Data Structures (CS2040S) - Semester 2", "CS2040S"],
    ["CS2040S_AY2526S1", "CS2040S"],
    ["Take CS2040S and MA1521", "CS2040S"],
    ["No module code here", null],
    ["CS2040", "CS2040"],
    ["", null],
  ];

  for (const [input, expected] of cases) {
    it(`'${input}' -> ${expected}`, () => {
      expect(extractModuleCode(input)).toBe(expected);
    });
  }

  it("does not match digits embedded in longer words", () => {
    expect(extractModuleCode("ABCDE2040S")).toBeNull();
    expect(extractModuleCode("CS2040SX1")).toBeNull();
  });
});

describe("matchCourseToModule", () => {
  const course = (overrides: Partial<CanvasCourseDTO>): CanvasCourseDTO => ({
    id: 101,
    name: "Data Structures and Algorithms",
    courseCode: "CS2040S",
    moduleCode: "CS2040S",
    ...overrides,
  });

  it("uses the courseMap override first", () => {
    expect(matchCourseToModule(course({}), modules, { "101": "mod-override" })).toBe(
      "mod-override",
    );
    // even when the moduleCode points at another module
    expect(
      matchCourseToModule(course({ id: 999, moduleCode: "MA1521" }), modules, { "999": "mod-override" }),
    ).toBe("mod-override");
  });

  it("matches by canvasCourseId before module code", () => {
    expect(matchCourseToModule(course({ moduleCode: "MA1521" }), modules)).toBe("mod-cs2040s");
  });

  it("matches by module code equality (case-insensitive)", () => {
    expect(
      matchCourseToModule(course({ id: 555, moduleCode: "ma1521" }), modules),
    ).toBe("mod-ma1521");
    expect(
      matchCourseToModule(course({ id: 556, moduleCode: "MA1521" }), modules, {}),
    ).toBe("mod-ma1521");
  });

  it("falls back to extracting a code from courseCode/name when moduleCode is null", () => {
    expect(
      matchCourseToModule(
        course({ id: 777, name: "Programming", courseCode: "IT2900 Programming", moduleCode: null }),
        modules,
      ),
    ).toBe("mod-it2900");
    expect(
      matchCourseToModule(
        course({ id: 778, name: "Intro to IT2900", courseCode: "XYZ", moduleCode: null }),
        modules,
      ),
    ).toBe("mod-it2900");
  });

  it("returns null when nothing matches", () => {
    expect(
      matchCourseToModule(course({ id: 888, moduleCode: "ES2660" }), modules),
    ).toBeNull();
    expect(
      matchCourseToModule(course({ id: 889, moduleCode: null, courseCode: "Nope", name: "Nope" }), modules),
    ).toBeNull();
  });
});

describe("mergeCanvas: creating tasks", () => {
  it("creates assignment and event tasks with the expected fields", () => {
    const result = mergeCanvas(makeResponse(), baseCtx());
    expect(result.stats).toEqual({ created: 6, updated: 0, unchanged: 0 });
    expect(result.toUpsert).toHaveLength(6);

    const ps1 = taskByRef(result.toUpsert, "canvas:assignment:1001");
    expect(ps1).toMatchObject({
      semesterId: "sem-1",
      moduleId: "mod-cs2040s",
      title: "Problem Set 1",
      notes: "Solve all questions.",
      kind: "assignment",
      status: "todo",
      priority: 3,
      due: "2027-01-20T15:59:00.000Z",
      allDay: false,
      source: "canvas",
      sourceRef: "canvas:assignment:1001",
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
      subtasks: [],
    });
    expect(ps1.id).toBeTruthy();

    const quiz = taskByRef(result.toUpsert, "canvas:assignment:1002");
    expect(quiz).toMatchObject({
      title: "Quiz 1",
      kind: "quiz",
      status: "done",
      completedAt: NOW_ISO,
      notes: "",
      moduleId: "mod-cs2040s",
    });

    const undated = taskByRef(result.toUpsert, "canvas:assignment:1003");
    expect(undated).toMatchObject({
      title: "Undated Homework",
      kind: "assignment", // "discussion" maps to assignment
      due: null,
      allDay: false,
      moduleId: "mod-ma1521",
      notes: "Do it whenever.",
    });

    const orphan = taskByRef(result.toUpsert, "canvas:assignment:1004");
    expect(orphan.moduleId).toBeNull();
    expect(orphan.due).toBe("2027-02-01T15:59:00.000Z");

    const evt1 = taskByRef(result.toUpsert, "canvas:event:evt-1");
    expect(evt1).toMatchObject({
      title: "Midterm Review Session",
      kind: "event",
      source: "canvas",
      sourceRef: "canvas:event:evt-1",
      moduleId: "mod-cs2040s",
      due: "2027-02-01T12:00:00+08:00",
      start: "2027-02-01T10:00:00+08:00",
      allDay: false,
      status: "todo",
      priority: 3,
      notes: "",
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });

    const evt2 = taskByRef(result.toUpsert, "canvas:event:evt-2");
    expect(evt2).toMatchObject({
      title: "Public Holiday",
      kind: "event",
      moduleId: null,
      due: "2027-02-08T00:00:00+08:00",
      start: "2027-02-08T00:00:00+08:00",
      allDay: true,
    });
  });

  it("skips events when includeEvents is false", () => {
    const result = mergeCanvas(makeResponse(), baseCtx([], { includeEvents: false }));
    expect(result.stats).toEqual({ created: 4, updated: 0, unchanged: 0 });
    expect(result.toUpsert).toHaveLength(4);
    expect(result.toUpsert.every((t) => t.kind !== "event")).toBe(true);
  });

  it("applies courseMap overrides to assignments and events", () => {
    const result = mergeCanvas(
      makeResponse(),
      baseCtx([], { courseMap: { "101": "mod-override", "202": "mod-override-2" } }),
    );
    expect(taskByRef(result.toUpsert, "canvas:assignment:1001").moduleId).toBe("mod-override");
    expect(taskByRef(result.toUpsert, "canvas:assignment:1003").moduleId).toBe("mod-override-2");
    expect(taskByRef(result.toUpsert, "canvas:event:evt-1").moduleId).toBe("mod-override");
  });

  it("creates tasks for assignments whose course is not in the course list (moduleId null)", () => {
    const resp = makeResponse({
      courses: [],
      assignments: [assignments[0]],
      events: [],
    });
    const result = mergeCanvas(resp, baseCtx());
    expect(result.stats.created).toBe(1);
    expect(result.toUpsert[0].moduleId).toBeNull();
  });
});

describe("mergeCanvas: idempotency and preserving user fields", () => {
  it("second sync with no Canvas changes yields no upserts and all unchanged", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const second = mergeCanvas(makeResponse(), baseCtx(first.toUpsert));
    expect(second.toUpsert).toEqual([]);
    expect(second.stats).toEqual({ created: 0, updated: 0, unchanged: 6 });
  });

  it("ignores user edits to priority, notes, focusDate, subtasks and status when Canvas is unchanged", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const edited = first.toUpsert.map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1001") return task;
      return {
        ...task,
        status: "doing",
        priority: 1,
        notes: "My own notes",
        focusDate: "2027-01-18",
        subtasks: [{ id: "st-1", title: "Q1", done: true }],
        reminder: { mode: "custom", items: [{ type: "before", minutes: 30 }] },
      };
    });

    const second = mergeCanvas(makeResponse(), baseCtx(edited));
    expect(second.toUpsert).toEqual([]);
    expect(second.stats).toEqual({ created: 0, updated: 0, unchanged: 6 });
  });

  it("updates Canvas-controlled fields while preserving user fields", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = first.toUpsert.map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1001") return task;
      return {
        ...task,
        id: "user-task-id",
        status: "doing",
        priority: 1,
        notes: "My own notes",
        focusDate: "2027-01-18",
        subtasks: [{ id: "st-1", title: "Q1", done: true }],
        reminder: { mode: "custom" as const, items: [{ type: "before" as const, minutes: 30 }] },
        createdAt: "2027-01-01T00:00:00+08:00",
        updatedAt: "2027-01-02T00:00:00+08:00",
      };
    });

    const modifiedAssignment: CanvasAssignmentDTO = {
      ...assignments[0],
      name: "Problem Set 1 (Revised)",
      description: "A new description that must not overwrite notes",
      dueAt: "2027-01-22T15:59:00.000Z",
      htmlUrl: "https://canvas.nus.edu.sg/courses/101/assignments/1001?rev=2",
      submitted: false,
    };
    const resp = makeResponse({
      assignments: [modifiedAssignment],
      events: [],
    });
    const result = mergeCanvas(
      resp,
      baseCtx(existing, { courseMap: { "101": "mod-override" } }),
    );

    expect(result.stats).toEqual({ created: 0, updated: 1, unchanged: 0 });
    expect(result.toUpsert).toHaveLength(1);
    const updated = result.toUpsert[0];
    expect(updated.id).toBe("user-task-id");
    expect(updated.status).toBe("doing");
    expect(updated.priority).toBe(1);
    expect(updated.notes).toBe("My own notes");
    expect(updated.focusDate).toBe("2027-01-18");
    expect(updated.subtasks).toEqual([{ id: "st-1", title: "Q1", done: true }]);
    expect(updated.reminder).toEqual({
      mode: "custom",
      items: [{ type: "before", minutes: 30 }],
    });
    expect(updated.createdAt).toBe("2027-01-01T00:00:00+08:00");
    expect(updated.updatedAt).toBe(NOW_ISO);
    expect(updated.title).toBe("Problem Set 1 (Revised)");
    expect(updated.due).toBe("2027-01-22T15:59:00.000Z");
    expect(updated).not.toHaveProperty("url");
    expect(updated.moduleId).toBe("mod-override");
    expect(updated.kind).toBe("assignment");
    expect(updated.sourceRef).toBe("canvas:assignment:1001");
    expect(updated.semesterId).toBe("sem-1");
  });
});

describe("mergeCanvas: Canvas htmlUrl is not stored on tasks", () => {
  it("ignores htmlUrl-only changes without creating updates", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const changed: CanvasAssignmentDTO = {
      ...assignments[0],
      htmlUrl: "https://canvas.nus.edu.sg/courses/101/assignments/1001?rev=3",
    };
    const resp = makeResponse({ assignments: [changed], events: [] });
    const result = mergeCanvas(resp, baseCtx(first.toUpsert));
    expect(result.toUpsert).toEqual([]);
    expect(result.stats).toEqual({ created: 0, updated: 0, unchanged: 1 });
    expect(result.toUpsert.every((task) => !("url" in task))).toBe(true);
  });
});

describe("mergeCanvas: submission status", () => {
  it("marks a not-done existing task done when the assignment was submitted", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = first.toUpsert.map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1002") return task;
      return { ...task, status: "doing", completedAt: null };
    });

    const result = mergeCanvas(makeResponse(), baseCtx(existing));
    expect(result.stats).toEqual({ created: 0, updated: 1, unchanged: 5 });
    const updated = taskByRef(result.toUpsert, "canvas:assignment:1002");
    expect(updated.status).toBe("done");
    expect(updated.completedAt).toBe(NOW_ISO);
    expect(updated.updatedAt).toBe(NOW_ISO);
    // preserves user priority etc.
    expect(updated.priority).toBe(3);
  });

  it("keeps an already-done task done and preserves its completedAt", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = first.toUpsert.map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1002") return task;
      return { ...task, status: "done", completedAt: "2027-01-10T00:00:00+08:00" };
    });

    const result = mergeCanvas(makeResponse(), baseCtx(existing));
    expect(result.toUpsert).toEqual([]);
    expect(result.stats).toEqual({ created: 0, updated: 0, unchanged: 6 });

    // A submitted assignment remains done for a completed task even if the task was marked done manually.
    const unsubmittedExisting = first.toUpsert.map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1001") return task;
      return { ...task, status: "done", completedAt: "2027-01-10T00:00:00+08:00" };
    });
    const resp = makeResponse({
      assignments: [{ ...assignments[0], submitted: true }, ...assignments.slice(1)],
    });
    const result2 = mergeCanvas(resp, baseCtx(unsubmittedExisting));
    // Only submitted flag changed but the task is already done: Canvas-controlled fields unchanged -> no update.
    expect(result2.toUpsert).toEqual([]);
    expect(result2.stats).toEqual({ created: 0, updated: 0, unchanged: 6 });
  });

  it("never un-does a done task when Canvas reports it as not submitted", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = first.toUpsert.map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1001") return task;
      return { ...task, status: "done", completedAt: "2027-01-10T00:00:00+08:00" };
    });
    const result = mergeCanvas(makeResponse(), baseCtx(existing));
    expect(result.toUpsert).toEqual([]);
    expect(result.stats.updated).toBe(0);
  });

  it("creates a submitted assignment as done with completedAt", () => {
    const result = mergeCanvas(
      makeResponse({ assignments: [assignments[1]], events: [] }),
      baseCtx(),
    );
    expect(result.toUpsert).toHaveLength(1);
    expect(result.toUpsert[0]).toMatchObject({
      status: "done",
      completedAt: NOW_ISO,
      kind: "quiz",
    });
  });
});

describe("mergeCanvas: events", () => {
  it("updates an existing event's sync fields while keeping user fields", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = first.toUpsert.map((task): Task => {
      if (task.sourceRef !== "canvas:event:evt-1") return task;
      return {
        ...task,
        id: "user-event-id",
        status: "done",
        priority: 2,
        notes: "Bring notes",
        createdAt: "2027-01-01T00:00:00+08:00",
      };
    });

    const updatedEvent: CanvasEventDTO = {
      ...events[0],
      title: "Midterm Review Session (Moved)",
      startAt: "2027-02-02T09:00:00+08:00",
      endAt: "2027-02-02T11:00:00+08:00",
      allDay: false,
      htmlUrl: "https://canvas.nus.edu.sg/courses/101/calendar_events/evt-1?moved=1",
    };
    const resp = makeResponse({ assignments: [], events: [updatedEvent] });
    const result = mergeCanvas(resp, baseCtx(existing, { courseMap: { "101": "mod-override" } }));

    expect(result.stats).toEqual({ created: 0, updated: 1, unchanged: 0 });
    const updated = taskByRef(result.toUpsert, "canvas:event:evt-1");
    expect(updated.id).toBe("user-event-id");
    expect(updated.status).toBe("done");
    expect(updated.priority).toBe(2);
    expect(updated.notes).toBe("Bring notes");
    expect(updated.createdAt).toBe("2027-01-01T00:00:00+08:00");
    expect(updated.title).toBe("Midterm Review Session (Moved)");
    expect(updated.due).toBe("2027-02-02T11:00:00+08:00");
    expect(updated.start).toBe("2027-02-02T09:00:00+08:00");
    expect(updated).not.toHaveProperty("url");
    expect(updated.moduleId).toBe("mod-override");
    expect(updated.updatedAt).toBe(NOW_ISO);
  });

  it("does not import or touch events when includeEvents is false", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = first.toUpsert.map((task): Task =>
      task.sourceRef === "canvas:event:evt-1" ? { ...task, title: "User title" } : task,
    );
    const result = mergeCanvas(makeResponse(), baseCtx(existing, { includeEvents: false }));
    expect(result.toUpsert).toEqual([]);
    expect(result.stats).toEqual({ created: 0, updated: 0, unchanged: 4 });
    // The locally edited event title was not overwritten or returned.
    expect(existing.find((t) => t.sourceRef === "canvas:event:evt-1")?.title).toBe("User title");
  });
});

describe("mergeCanvas: user edits and deletions", () => {
  const edit = (ref: string, patch: Partial<Task>): Task[] =>
    mergeCanvas(makeResponse(), baseCtx()).toUpsert.map((task) =>
      task.sourceRef === ref ? { ...task, ...patch } : task,
    );

  it("keeps an edited field while updating an unedited one", () => {
    const existing = edit("canvas:assignment:1001", {
      title: "My title",
      userEdited: ["title"],
    });
    const resp = makeResponse({
      assignments: [{ ...assignments[0], name: "Renamed", dueAt: "2027-01-22T15:59:00.000Z" }],
      events: [],
    });
    const result = mergeCanvas(resp, baseCtx(existing));
    expect(result.toUpsert).toHaveLength(1);
    expect(result.toUpsert[0].title).toBe("My title");
    expect(result.toUpsert[0].due).toBe("2027-01-22T15:59:00.000Z");
  });

  it("yields no upsert when only edited fields differ", () => {
    const existing = edit("canvas:assignment:1001", {
      title: "My title",
      due: null,
      moduleId: null,
      userEdited: ["title", "due", "moduleId"],
    });
    const result = mergeCanvas(makeResponse(), baseCtx(existing));
    expect(result.toUpsert).toEqual([]);
    expect(result.stats).toEqual({ created: 0, updated: 0, unchanged: 6 });
  });

  it("protects an event's start and allDay when due was edited", () => {
    const existing = edit("canvas:event:evt-1", {
      due: "2027-03-01T00:00:00+08:00",
      start: "2027-03-01T00:00:00+08:00",
      allDay: true,
      userEdited: ["due"],
    });
    const result = mergeCanvas(makeResponse(), baseCtx(existing));
    expect(result.toUpsert).toEqual([]);
  });

  it("still marks an edited task done when submitted", () => {
    const existing = edit("canvas:assignment:1002", {
      title: "My quiz",
      status: "todo",
      completedAt: null,
      userEdited: ["title"],
    });
    const result = mergeCanvas(makeResponse(), baseCtx(existing));
    const quiz = taskByRef(result.toUpsert, "canvas:assignment:1002");
    expect(quiz.status).toBe("done");
    expect(quiz.title).toBe("My quiz");
  });

  it("does not recreate an excluded assignment or event", () => {
    const excludedRefs = ["canvas:assignment:1001", "canvas:event:evt-1"];
    const result = mergeCanvas(makeResponse(), baseCtx([], { excludedRefs }));
    expect(result.stats).toEqual({ created: 4, updated: 0, unchanged: 0 });
    expect(result.toUpsert.map((t) => t.sourceRef)).not.toContain(excludedRefs[0]);
    expect(result.toUpsert.map((t) => t.sourceRef)).not.toContain(excludedRefs[1]);
  });

  it("still updates an excluded ref that has an existing task", () => {
    const existing = edit("canvas:assignment:1001", { title: "Old title" });
    const result = mergeCanvas(
      makeResponse(),
      baseCtx(existing, { excludedRefs: ["canvas:assignment:1001"] }),
    );
    expect(taskByRef(result.toUpsert, "canvas:assignment:1001").title).toBe("Problem Set 1");
  });
});

describe("mergeCanvas: unrelated tasks", () => {
  it("leaves tasks that are not in the Canvas payload untouched", () => {
    const userTask: Task = {
      id: "manual-task",
      semesterId: "sem-1",
      moduleId: "mod-cs2040s",
      title: "Read notes",
      notes: "",
      kind: "reading",
      status: "todo",
      priority: 3,
      due: "2027-01-20T15:59:00.000Z",
      allDay: false,
      subtasks: [],
      source: "manual",
      sourceRef: null,
      createdAt: "2027-01-01T00:00:00+08:00",
      updatedAt: "2027-01-01T00:00:00+08:00",
    };
    const result = mergeCanvas(makeResponse(), baseCtx([userTask]));
    expect(result.stats).toEqual({ created: 6, updated: 0, unchanged: 0 });
    expect(result.toUpsert.some((t) => t.id === "manual-task")).toBe(false);
  });
});
