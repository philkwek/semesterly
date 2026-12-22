import { describe, expect, it } from "vitest";
import type {
  AutomationRule,
  CanvasAssignmentDTO,
  CanvasCourseDTO,
  CanvasEventDTO,
  CanvasSyncResponse,
  Module,
  Semester,
  Task,
} from "@/lib/types";
import {
  IGNORE_COURSE,
  extractModuleCode,
  matchCourseToModule,
  mergeCanvas,
  type MergeCanvasResult,
} from "@/lib/canvasSync";
import { descriptionKey, editPending, notesFromCanvas, pendingToTask } from "@/lib/canvasPending";
import { materializeRule } from "@/lib/recurrence";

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

/** Turns the new pending items from a merge into tasks, as accepting all would. */
function importAll(result: MergeCanvasResult): Task[] {
  return result.pendingUpsert.map((item) => pendingToTask(item, NOW_ISO));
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
  it("puts assignment and event pending items with the expected fields", () => {
    const result = mergeCanvas(makeResponse(), baseCtx());
    expect(result.stats).toEqual({ added: 6, updated: 0, unchanged: 0 });
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert).toHaveLength(6);

    const created = result.pendingUpsert.map((item) => {
      if (item.ref === "canvas:assignment:1001") {
        return pendingToTask(
          { ...item, summary: { key: descriptionKey(item), text: "- Solve all questions." } },
          NOW_ISO,
        );
      }
      if (item.ref === "canvas:assignment:1003") {
        return pendingToTask(
          { ...item, summary: { key: descriptionKey(item), text: "- Do it whenever." } },
          NOW_ISO,
        );
      }
      return pendingToTask(item, NOW_ISO);
    });
    const ps1 = taskByRef(created, "canvas:assignment:1001");
    expect(ps1).toMatchObject({
      semesterId: "sem-1",
      moduleId: "mod-cs2040s",
      title: "Problem Set 1",
      notes: "- Solve all questions.",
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

    const quiz = taskByRef(created, "canvas:assignment:1002");
    expect(quiz).toMatchObject({
      title: "Quiz 1",
      kind: "quiz",
      status: "done",
      completedAt: NOW_ISO,
      notes: "",
      moduleId: "mod-cs2040s",
    });

    const undated = taskByRef(created, "canvas:assignment:1003");
    expect(undated).toMatchObject({
      title: "Undated Homework",
      kind: "assignment", // "discussion" maps to assignment
      due: null,
      allDay: false,
      moduleId: "mod-ma1521",
      notes: "- Do it whenever.",
    });

    const orphan = taskByRef(created, "canvas:assignment:1004");
    expect(orphan.moduleId).toBeNull();
    expect(orphan.due).toBe("2027-02-01T15:59:00.000Z");

    const evt1 = taskByRef(created, "canvas:event:evt-1");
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

    const evt2 = taskByRef(created, "canvas:event:evt-2");
    expect(evt2).toMatchObject({
      title: "Public Holiday",
      kind: "event",
      moduleId: null,
      due: "2027-02-08T23:59:00+08:00",
      start: "2027-02-08T00:00:00+08:00",
      allDay: true,
    });
  });

  it("puts a new item in pending and never in toUpsert", () => {
    const resp = makeResponse({ assignments: [assignments[0]], events: [] });
    const result = mergeCanvas(resp, baseCtx());
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert).toHaveLength(1);
    expect(result.pendingUpsert[0]).toMatchObject({
      ref: "canvas:assignment:1001",
      id: "canvas_assignment_1001",
      semesterId: "sem-1",
      title: "Problem Set 1",
      submitted: false,
    });
  });

  it("skips events when includeEvents is false", () => {
    const result = mergeCanvas(makeResponse(), baseCtx([], { includeEvents: false }));
    expect(result.stats).toEqual({ added: 4, updated: 0, unchanged: 0 });
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert).toHaveLength(4);
    expect(result.pendingUpsert.every((item) => item.kind !== "event")).toBe(true);
  });

  it("applies courseMap overrides to assignments and events", () => {
    const result = mergeCanvas(
      makeResponse(),
      baseCtx([], { courseMap: { "101": "mod-override", "202": "mod-override-2" } }),
    );
    expect(result.toUpsert).toEqual([]);
    const created = importAll(result);
    expect(taskByRef(created, "canvas:assignment:1001").moduleId).toBe("mod-override");
    expect(taskByRef(created, "canvas:assignment:1003").moduleId).toBe("mod-override-2");
    expect(taskByRef(created, "canvas:event:evt-1").moduleId).toBe("mod-override");
  });

  it("creates tasks for assignments whose course is not in the course list (moduleId null)", () => {
    const resp = makeResponse({
      courses: [],
      assignments: [assignments[0]],
      events: [],
    });
    const result = mergeCanvas(resp, baseCtx());
    expect(result.stats.added).toBe(1);
    expect(result.toUpsert).toEqual([]);
    const created = importAll(result);
    expect(created[0].moduleId).toBeNull();
  });
});

describe("mergeCanvas: idempotency and preserving user fields", () => {
  it("second sync with no Canvas changes yields no upserts and all unchanged", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const second = mergeCanvas(makeResponse(), baseCtx(importAll(first)));
    expect(second.toUpsert).toEqual([]);
    expect(second.pendingUpsert).toEqual([]);
    expect(second.pendingRemove).toEqual([]);
    expect(second.stats).toEqual({ added: 0, updated: 0, unchanged: 6 });
  });

  it("ignores user edits to priority, notes, focusDate, subtasks and status when Canvas is unchanged", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const edited = importAll(first).map((task): Task => {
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
    expect(second.pendingUpsert).toEqual([]);
    expect(second.stats).toEqual({ added: 0, updated: 0, unchanged: 6 });
  });

  it("updates Canvas-controlled fields while preserving user fields", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = importAll(first).map((task): Task => {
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

    expect(result.stats).toEqual({ added: 0, updated: 1, unchanged: 0 });
    expect(result.toUpsert).toHaveLength(1);
    expect(result.pendingUpsert).toEqual([]);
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
    const result = mergeCanvas(resp, baseCtx(importAll(first)));
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert).toEqual([]);
    expect(result.stats).toEqual({ added: 0, updated: 0, unchanged: 1 });
    expect(result.toUpsert.every((task) => !("url" in task))).toBe(true);
  });
});

describe("mergeCanvas: submission status", () => {
  it("marks a not-done existing task done when the assignment was submitted", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = importAll(first).map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1002") return task;
      return { ...task, status: "doing", completedAt: null };
    });

    const result = mergeCanvas(makeResponse(), baseCtx(existing));
    expect(result.stats).toEqual({ added: 0, updated: 1, unchanged: 5 });
    const updated = taskByRef(result.toUpsert, "canvas:assignment:1002");
    expect(updated.status).toBe("done");
    expect(updated.completedAt).toBe(NOW_ISO);
    expect(updated.updatedAt).toBe(NOW_ISO);
    // preserves user priority etc.
    expect(updated.priority).toBe(3);
  });

  it("keeps an already-done task done and preserves its completedAt", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const created = importAll(first);
    const existing = created.map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1002") return task;
      return { ...task, status: "done", completedAt: "2027-01-10T00:00:00+08:00" };
    });

    const result = mergeCanvas(makeResponse(), baseCtx(existing));
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert).toEqual([]);
    expect(result.stats).toEqual({ added: 0, updated: 0, unchanged: 6 });

    // A submitted assignment remains done for a completed task even if the task was marked done manually.
    const unsubmittedExisting = created.map((task): Task => {
      if (task.sourceRef !== "canvas:assignment:1001") return task;
      return { ...task, status: "done", completedAt: "2027-01-10T00:00:00+08:00" };
    });
    const resp = makeResponse({
      assignments: [{ ...assignments[0], submitted: true }, ...assignments.slice(1)],
    });
    const result2 = mergeCanvas(resp, baseCtx(unsubmittedExisting));
    // Only submitted flag changed but the task is already done: Canvas-controlled fields unchanged -> no update.
    expect(result2.toUpsert).toEqual([]);
    expect(result2.pendingUpsert).toEqual([]);
    expect(result2.stats).toEqual({ added: 0, updated: 0, unchanged: 6 });
  });

  it("never un-does a done task when Canvas reports it as not submitted", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = importAll(first).map((task): Task => {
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
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert).toHaveLength(1);
    expect(result.pendingUpsert[0].submitted).toBe(true);
    const created = importAll(result);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      status: "done",
      completedAt: NOW_ISO,
      kind: "quiz",
    });
  });
});

describe("mergeCanvas: events", () => {
  it("updates an existing event's sync fields while keeping user fields", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const existing = importAll(first).map((task): Task => {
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

    expect(result.stats).toEqual({ added: 0, updated: 1, unchanged: 0 });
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
    const existing = importAll(first).map((task): Task =>
      task.sourceRef === "canvas:event:evt-1" ? { ...task, title: "User title" } : task,
    );
    const result = mergeCanvas(makeResponse(), baseCtx(existing, { includeEvents: false }));
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert).toEqual([]);
    expect(result.stats).toEqual({ added: 0, updated: 0, unchanged: 4 });
    // The locally edited event title was not overwritten or returned.
    expect(existing.find((t) => t.sourceRef === "canvas:event:evt-1")?.title).toBe("User title");
  });
});

describe("mergeCanvas: user edits and deletions", () => {
  const edit = (ref: string, patch: Partial<Task>): Task[] =>
    importAll(mergeCanvas(makeResponse(), baseCtx())).map((task) =>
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
    expect(result.stats).toEqual({ added: 0, updated: 0, unchanged: 6 });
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
    expect(result.stats).toEqual({ added: 4, updated: 0, unchanged: 0 });
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert.map((item) => item.ref)).not.toContain(excludedRefs[0]);
    expect(result.pendingUpsert.map((item) => item.ref)).not.toContain(excludedRefs[1]);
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
    expect(result.stats).toEqual({ added: 6, updated: 0, unchanged: 0 });
    expect(result.toUpsert.some((t) => t.id === "manual-task")).toBe(false);
    expect(result.pendingUpsert).toHaveLength(6);
  });
});

describe("mergeCanvas: pending list and linked tasks", () => {
  it("is idempotent when the pending list is passed back", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const second = mergeCanvas(
      makeResponse(),
      baseCtx([], { pending: first.pendingUpsert }),
    );
    expect(second.toUpsert).toEqual([]);
    expect(second.pendingUpsert).toEqual([]);
    expect(second.pendingRemove).toEqual([]);
    expect(second.stats).toEqual({ added: 0, updated: 0, unchanged: 0 });
  });

  it("refreshes Canvas changes on a pending item but keeps hand-edited fields", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const item = first.pendingUpsert.find((p) => p.ref === "canvas:assignment:1001");
    if (!item) throw new Error("pending item not found");
    const edited = editPending(item, { kind: "lab" }, NOW_ISO);
    expect(edited.userEdited).toEqual(["kind"]);
    const pending = first.pendingUpsert.map((p) => (p.ref === item.ref ? edited : p));

    const changed: CanvasAssignmentDTO = {
      ...assignments[0],
      name: "Problem Set 1 (Revised)",
      description: "Updated notes",
      dueAt: "2027-01-28T15:59:00.000Z",
      submitted: true,
    };
    const resp = makeResponse({
      assignments: [changed, ...assignments.slice(1)],
    });
    const result = mergeCanvas(resp, baseCtx([], { pending }));
    expect(result.pendingUpsert).toHaveLength(1);
    const refreshed = result.pendingUpsert[0];
    expect(refreshed.ref).toBe("canvas:assignment:1001");
    expect(refreshed.title).toBe("Problem Set 1 (Revised)");
    expect(refreshed.due).toBe("2027-01-28T15:59:00.000Z");
    expect(refreshed.notes).toBe("Updated notes");
    expect(refreshed.submitted).toBe(true);
    expect(refreshed.kind).toBe("lab");
    expect(refreshed.userEdited).toEqual(["kind"]);
    expect(refreshed.updatedAt).toBe(NOW_ISO);
  });

  it("keeps an old summary on a pending item when its description changes", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const item = first.pendingUpsert.find((p) => p.ref === "canvas:assignment:1001");
    if (!item) throw new Error("pending item not found");
    const summary = { key: descriptionKey(item), text: "- Solve all questions." };
    const pending = first.pendingUpsert.map((p) => (p.ref === item.ref ? { ...p, summary } : p));
    expect(notesFromCanvas({ ...item, summary })).toBe("- Solve all questions.");

    const changed: CanvasAssignmentDTO = {
      ...assignments[0],
      description: "A brand new description.",
    };
    const result = mergeCanvas(
      makeResponse({ assignments: [changed, ...assignments.slice(1)] }),
      baseCtx([], { pending }),
    );
    const refreshed = result.pendingUpsert.find((p) => p.ref === item.ref);
    if (!refreshed) throw new Error("pending item not refreshed");
    expect(refreshed.summary).toBe(summary);
    expect(refreshed.notes).toBe("A brand new description.");
    expect(notesFromCanvas(refreshed)).toBe("");
  });

  it("keeps a pending item's summary current when its description is unchanged", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const item = first.pendingUpsert.find((p) => p.ref === "canvas:assignment:1001");
    if (!item) throw new Error("pending item not found");
    const summary = { key: descriptionKey(item), text: "- Solve all questions." };
    const pending = first.pendingUpsert.map((p) => (p.ref === item.ref ? { ...p, summary } : p));

    const renamed: CanvasAssignmentDTO = { ...assignments[0], name: "Problem Set 1 (Renamed)" };
    const result = mergeCanvas(
      makeResponse({ assignments: [renamed, ...assignments.slice(1)] }),
      baseCtx([], { pending }),
    );
    const refreshed = result.pendingUpsert.find((p) => p.ref === item.ref);
    if (!refreshed) throw new Error("pending item not refreshed");
    expect(refreshed.summary).toBe(summary);
    expect(notesFromCanvas(refreshed)).toBe("- Solve all questions.");
  });

  it("clears a stored AI similar match when Canvas changes matching fields", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const item = first.pendingUpsert.find((p) => p.ref === "canvas:assignment:1001");
    if (!item) throw new Error("pending item not found");
    const similar = { key: "k", taskId: "task-1" };
    const pending = first.pendingUpsert.map((p) => (p.ref === item.ref ? { ...p, similar } : p));

    const remapped = mergeCanvas(
      makeResponse(),
      baseCtx([], { pending, courseMap: { "101": "mod-ma1521" } }),
    );
    const refreshed = remapped.pendingUpsert.find((p) => p.ref === item.ref);
    expect(refreshed?.moduleId).toBe("mod-ma1521");
    expect(refreshed).not.toHaveProperty("similar");

    const notesOnly = mergeCanvas(
      makeResponse({
        assignments: [{ ...assignments[0], description: "Different text" }, ...assignments.slice(1)],
      }),
      baseCtx([], { pending }),
    );
    expect(notesOnly.pendingUpsert.find((p) => p.ref === item.ref)?.similar).toEqual(similar);
  });

  it("does not suggest a dismissed ref again and removes a stale pending item", () => {
    const excludedRefs = ["canvas:assignment:1001"];
    const fresh = mergeCanvas(makeResponse(), baseCtx([], { excludedRefs }));
    expect(fresh.toUpsert).toEqual([]);
    expect(fresh.pendingUpsert.map((item) => item.ref)).not.toContain("canvas:assignment:1001");

    const first = mergeCanvas(makeResponse(), baseCtx());
    const result = mergeCanvas(
      makeResponse(),
      baseCtx([], { pending: first.pendingUpsert, excludedRefs }),
    );
    expect(result.pendingRemove).toContain("canvas_assignment_1001");
  });

  it("leaves a linked manual task alone and removes its pending entry", () => {
    const manual: Task = {
      id: "manual-linked",
      semesterId: "sem-1",
      moduleId: null,
      title: "My linked task",
      notes: "Keep me",
      kind: "reading",
      status: "todo",
      priority: 1,
      due: "2027-03-01T00:00:00+08:00",
      allDay: false,
      subtasks: [],
      source: "manual",
      sourceRef: null,
      canvasRefs: ["canvas:assignment:1001"],
      createdAt: "2027-01-01T00:00:00+08:00",
      updatedAt: "2027-01-01T00:00:00+08:00",
    };

    const fresh = mergeCanvas(makeResponse(), baseCtx([manual]));
    expect(fresh.pendingUpsert.map((item) => item.ref)).not.toContain("canvas:assignment:1001");
    expect(fresh.toUpsert).toEqual([]);

    const first = mergeCanvas(makeResponse(), baseCtx());
    const result = mergeCanvas(
      makeResponse(),
      baseCtx([manual], { pending: first.pendingUpsert }),
    );
    expect(result.toUpsert).toEqual([]);
    expect(result.pendingUpsert.map((item) => item.ref)).not.toContain("canvas:assignment:1001");
    expect(result.pendingRemove).toContain("canvas_assignment_1001");
    expect(manual.title).toBe("My linked task");
    expect(manual.due).toBe("2027-03-01T00:00:00+08:00");
    expect(manual.moduleId).toBeNull();
  });

  it("marks a linked task done with completedAt when Canvas reports it submitted", () => {
    const manual: Task = {
      id: "manual-linked",
      semesterId: "sem-1",
      moduleId: null,
      title: "My linked quiz",
      notes: "Keep me",
      kind: "reading",
      status: "todo",
      priority: 1,
      due: "2027-03-01T00:00:00+08:00",
      allDay: false,
      subtasks: [],
      source: "manual",
      sourceRef: null,
      canvasRefs: ["canvas:assignment:1002"],
      createdAt: "2027-01-01T00:00:00+08:00",
      updatedAt: "2027-01-01T00:00:00+08:00",
    };
    const result = mergeCanvas(makeResponse(), baseCtx([manual]));
    expect(result.toUpsert).toEqual([
      {
        ...manual,
        status: "done",
        completedAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
    ]);
    expect(result.pendingUpsert.map((item) => item.ref)).not.toContain("canvas:assignment:1002");
  });

  it("keeps the source of a linked automation task and materializeRule does not replace it", () => {
    const autoTask: Task = {
      id: "auto-task",
      semesterId: "sem-1",
      moduleId: "mod-cs2040s",
      title: "CS2040S Quiz 1",
      notes: "",
      kind: "quiz",
      status: "todo",
      priority: 3,
      due: "2027-01-11T23:59:00+08:00",
      allDay: false,
      subtasks: [],
      source: "automation",
      sourceRef: "rule:rule-1:w1:d1",
      canvasRefs: ["canvas:assignment:1002"],
      createdAt: "2027-01-01T00:00:00+08:00",
      updatedAt: "2027-01-01T00:00:00+08:00",
    };
    const result = mergeCanvas(makeResponse(), baseCtx([autoTask]));
    const updated = taskByRef(result.toUpsert, "rule:rule-1:w1:d1");
    expect(updated.source).toBe("automation");
    expect(updated.sourceRef).toBe("rule:rule-1:w1:d1");
    expect(updated.canvasRefs).toEqual(["canvas:assignment:1002"]);
    expect(updated.title).toBe("CS2040S Quiz 1");
    expect(updated.due).toBe("2027-01-11T23:59:00+08:00");
    expect(updated.status).toBe("done");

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
    const rule: AutomationRule = {
      id: "rule-1",
      semesterId: "sem-1",
      moduleId: "mod-cs2040s",
      enabled: true,
      titleTemplate: "{code} Quiz {week}",
      kind: "quiz",
      priority: 3,
      notes: "",
      weeks: [1],
      days: [1],
      dueTime: "23:59",
      excludedKeys: [],
      createdAt: "2026-12-01T00:00:00+08:00",
      updatedAt: "2026-12-01T00:00:00+08:00",
    };
    const materialized = materializeRule(rule, sem, modules[0], [updated], NOW);
    expect(materialized.toUpsert).toEqual([]);
    expect(materialized.toDelete).toEqual([]);
  });

  it("does not put an already imported Canvas task in pending", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const ps1 = taskByRef(importAll(first), "canvas:assignment:1001");
    const result = mergeCanvas(makeResponse(), baseCtx([ps1]));
    expect(result.pendingUpsert.map((item) => item.ref)).not.toContain("canvas:assignment:1001");
    expect(result.pendingUpsert).toHaveLength(5);
    expect(result.toUpsert).toEqual([]);
    expect(result.stats).toEqual({ added: 5, updated: 0, unchanged: 1 });
  });

  it("skips a ref already imported in another semester without updating that task", () => {
    const otherSemTask: Task = {
      id: "other-sem-task",
      semesterId: "sem-2",
      moduleId: "mod-other",
      title: "Old title",
      notes: "",
      kind: "assignment",
      status: "todo",
      priority: 3,
      due: "2027-01-01T00:00:00+08:00",
      allDay: false,
      subtasks: [],
      source: "canvas",
      sourceRef: "canvas:assignment:1001",
      createdAt: "2026-12-01T00:00:00+08:00",
      updatedAt: "2026-12-01T00:00:00+08:00",
    };
    const result = mergeCanvas(makeResponse(), baseCtx([otherSemTask]));
    expect(result.pendingUpsert.map((item) => item.ref)).not.toContain("canvas:assignment:1001");
    expect(result.pendingUpsert).toHaveLength(5);
    expect(result.toUpsert).toEqual([]);
    expect(result.stats).toEqual({ added: 5, updated: 0, unchanged: 0 });
    expect(otherSemTask.title).toBe("Old title");
    expect(otherSemTask.due).toBe("2027-01-01T00:00:00+08:00");
    expect(otherSemTask.moduleId).toBe("mod-other");
  });

  it("leaves a pending item from another semester alone", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const foreign = { ...first.pendingUpsert[0], semesterId: "sem-2" };
    const result = mergeCanvas(makeResponse(), baseCtx([], { pending: [foreign] }));
    expect(result.pendingUpsert.map((item) => item.ref)).not.toContain(foreign.ref);
    expect(result.pendingRemove).not.toContain(foreign.id);
  });

  it("removes an unedited pending item missing from Canvas and keeps an edited one", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const item = first.pendingUpsert.find((p) => p.ref === "canvas:assignment:1001");
    if (!item) throw new Error("pending item not found");
    const resp = makeResponse({ assignments: assignments.slice(1) });

    const removed = mergeCanvas(resp, baseCtx([], { pending: [item] }));
    expect(removed.pendingRemove).toContain(item.id);

    const edited = editPending(item, { title: "My title" }, NOW_ISO);
    const kept = mergeCanvas(resp, baseCtx([], { pending: [edited] }));
    expect(kept.pendingRemove).not.toContain(edited.id);
    expect(kept.pendingUpsert.map((p) => p.ref)).not.toContain(edited.ref);
  });

  it("clears edited pending items for an ignored course and when events are excluded", () => {
    const first = mergeCanvas(makeResponse(), baseCtx());
    const assignment = first.pendingUpsert.find((p) => p.ref === "canvas:assignment:1001");
    const event = first.pendingUpsert.find((p) => p.ref === "canvas:event:evt-1");
    if (!assignment || !event) throw new Error("pending items not found");

    const editedAssignment = editPending(assignment, { title: "My title" }, NOW_ISO);
    const ignored = mergeCanvas(
      makeResponse({ assignments: [], events: [] }),
      baseCtx([], {
        pending: [editedAssignment],
        courseMap: { "101": IGNORE_COURSE },
      }),
    );
    expect(ignored.pendingRemove).toContain(editedAssignment.id);
    expect(ignored.pendingUpsert).toEqual([]);

    const editedEvent = editPending(event, { title: "My event" }, NOW_ISO);
    const noEvents = mergeCanvas(
      makeResponse({ assignments: [], events }),
      baseCtx([], { pending: [editedEvent], includeEvents: false }),
    );
    expect(noEvents.pendingRemove).toContain(editedEvent.id);
    expect(noEvents.pendingUpsert).toEqual([]);
  });

  it("produces one pending item for duplicate ids in the response", () => {
    const resp = makeResponse({
      assignments: [assignments[0], assignments[0]],
      events: [],
    });
    const result = mergeCanvas(resp, baseCtx());
    expect(result.pendingUpsert).toHaveLength(1);
    expect(result.pendingUpsert[0].ref).toBe("canvas:assignment:1001");
    expect(result.stats.added).toBe(1);
  });
});

describe("mergeCanvas: semester dates, all-day events and unlinked courses", () => {
  const semester: Semester = {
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
  const dated = (dueAt: string | null) =>
    makeResponse({ assignments: [{ ...assignments[0], dueAt }], events: [] });

  it("skips new items dated outside the semester and its margin", () => {
    const added = (dueAt: string | null) =>
      mergeCanvas(dated(dueAt), baseCtx([], { semester })).stats.added;
    expect(added("2027-01-04T12:00:00+08:00")).toBe(1);
    expect(added("2027-01-03T12:00:00+08:00")).toBe(0);
    expect(added("2027-08-20T12:00:00+08:00")).toBe(0);
    expect(added(null)).toBe(1);
  });

  it("moves an unedited waiting item to the semester its date falls in", () => {
    const [waiting] = mergeCanvas(dated("2027-01-20T12:00:00+08:00"), baseCtx()).pendingUpsert;
    const old = { ...waiting, semesterId: "sem-0" };
    const move = (item: typeof old) =>
      mergeCanvas(dated("2027-01-20T12:00:00+08:00"), baseCtx([], { semester, pending: [item] }));
    expect(move(old).pendingUpsert).toMatchObject([{ id: old.id, semesterId: "sem-1" }]);
    expect(move(old).pendingRemove).toEqual([]);
    expect(move({ ...old, userEdited: ["title"] }).pendingUpsert).toEqual([]);
  });

  it("makes all-day events due at 23:59 on their last day", () => {
    const due = (endAt: string | null) =>
      mergeCanvas(
        makeResponse({ assignments: [], events: [{ ...events[1], endAt }] }),
        baseCtx(),
      ).pendingUpsert[0].due;
    const lastMinute = "2027-02-08T23:59:00+08:00";
    expect(due(null)).toBe(lastMinute);
    expect(due("2027-02-08T00:00:00+08:00")).toBe(lastMinute);
    expect(due("2027-02-09T00:00:00+08:00")).toBe(lastMinute);
    expect(due("2027-02-07T16:00:00Z")).toBe(lastMinute);
  });

  it("does not auto-match a course set to not linked", () => {
    expect(matchCourseToModule(courses[0], modules, { "101": "" })).toBeNull();
  });
});
