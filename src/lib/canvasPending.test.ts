import { describe, expect, it } from "vitest";
import type { CanvasPendingItem, Task } from "@/lib/types";
import { idFromSourceRef } from "@/lib/id";
import {
  descriptionKey,
  editPending,
  findSuggestedTask,
  mergeIntoTask,
  notesFromCanvas,
  pendingToTask,
  pendingWithoutModule,
  removeFilledDetails,
} from "@/lib/canvasPending";

const NOW_ISO = "2027-01-15T02:00:00.000Z";

function makePending(overrides: Partial<CanvasPendingItem> = {}): CanvasPendingItem {
  return {
    id: "canvas_assignment_1001",
    ref: "canvas:assignment:1001",
    courseId: 101,
    semesterId: "sem-1",
    moduleId: "mod-cs2040s",
    title: "Problem Set 1",
    notes: "Solve all questions.",
    kind: "assignment",
    priority: 3,
    due: "2027-01-20T15:59:00.000Z",
    allDay: false,
    submitted: false,
    createdAt: "2027-01-14T00:00:00.000Z",
    updatedAt: "2027-01-14T00:00:00.000Z",
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: null,
    title: "Task",
    notes: "",
    kind: "todo",
    status: "todo",
    priority: 3,
    due: null,
    allDay: false,
    subtasks: [],
    source: "manual",
    sourceRef: null,
    createdAt: "2027-01-14T00:00:00.000Z",
    updatedAt: "2027-01-14T00:00:00.000Z",
    ...overrides,
  };
}

function withSummary(item: CanvasPendingItem, text: string): CanvasPendingItem {
  return { ...item, summary: { key: descriptionKey(item), text } };
}

describe("notesFromCanvas", () => {
  it("returns nothing without a summary", () => {
    expect(notesFromCanvas(makePending())).toBe("");
  });

  it("returns nothing when the summary is for an older description", () => {
    const old = makePending({ notes: "An older description." });
    const item = makePending({ summary: { key: descriptionKey(old), text: "- Old point" } });
    expect(notesFromCanvas(item)).toBe("");
  });

  it("returns the summary text when it matches the description", () => {
    const item = withSummary(makePending(), "- Solve all questions.");
    expect(notesFromCanvas(item)).toBe("- Solve all questions.");
  });
});

describe("pendingToTask", () => {
  it("never copies the raw description into notes", () => {
    const item = makePending();
    const plain = pendingToTask(item, NOW_ISO);
    expect(plain.notes).toBe("");
    expect(plain.notes).not.toContain(item.notes);

    const summarised = pendingToTask(withSummary(item, "- Do every question."), NOW_ISO);
    expect(summarised.notes).toBe("- Do every question.");
    expect(summarised.notes).not.toContain(item.notes);
  });

  it("builds a Canvas task from the pending item", () => {
    const item = withSummary(makePending(), "- Solve all questions.");
    expect(pendingToTask(item, NOW_ISO)).toEqual({
      id: item.id,
      semesterId: "sem-1",
      moduleId: "mod-cs2040s",
      title: "Problem Set 1",
      notes: "- Solve all questions.",
      kind: "assignment",
      status: "todo",
      priority: 3,
      due: "2027-01-20T15:59:00.000Z",
      allDay: false,
      subtasks: [],
      source: "canvas",
      sourceRef: "canvas:assignment:1001",
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });
  });

  it("marks a submitted item done with completedAt", () => {
    const task = pendingToTask(makePending({ submitted: true }), NOW_ISO);
    expect(task.status).toBe("done");
    expect(task.completedAt).toBe(NOW_ISO);
  });

  it("copies userEdited without sharing the array", () => {
    const item = makePending({ userEdited: ["title", "due"] });
    const task = pendingToTask(item, NOW_ISO);
    expect(task.userEdited).toEqual(["title", "due"]);
    expect(task.userEdited).not.toBe(item.userEdited);
    expect(pendingToTask(makePending(), NOW_ISO)).not.toHaveProperty("userEdited");
  });

  it("includes start only when present", () => {
    const start = "2027-01-19T10:00:00.000Z";
    expect(pendingToTask(makePending({ start }), NOW_ISO).start).toBe(start);
    expect(pendingToTask(makePending(), NOW_ISO)).not.toHaveProperty("start");
  });
});

describe("editPending", () => {
  it("records changed fields and updates updatedAt", () => {
    const item = makePending();
    const edited = editPending(item, { title: "My title", kind: "quiz" }, NOW_ISO);
    expect(edited.title).toBe("My title");
    expect(edited.kind).toBe("quiz");
    expect(edited.userEdited).toEqual(["title", "kind"]);
    expect(edited.updatedAt).toBe(NOW_ISO);

    const later = editPending(edited, { priority: 1 }, "2027-01-16T00:00:00.000Z");
    expect(later.userEdited).toEqual(["title", "kind", "priority"]);
    expect(later.updatedAt).toBe("2027-01-16T00:00:00.000Z");
  });

  it("returns the same object when nothing changed", () => {
    const item = makePending();
    expect(editPending(item, {}, NOW_ISO)).toBe(item);
    expect(
      editPending(item, { title: item.title, due: item.due, allDay: item.allDay }, NOW_ISO),
    ).toBe(item);
  });

  it("counts an allDay change as a due edit", () => {
    const item = makePending({ allDay: false });
    expect(editPending(item, { allDay: true }, NOW_ISO).userEdited).toEqual(["due"]);
    expect(
      editPending(item, { due: "2027-02-01T15:59:00.000Z" }, NOW_ISO).userEdited,
    ).toEqual(["due"]);
  });

  it("clears similar unless only priority changed", () => {
    const item = makePending({ similar: { key: "match-key", taskId: "task-1" } });
    const priorityOnly = editPending(item, { priority: 1 }, NOW_ISO);
    expect(priorityOnly.userEdited).toEqual(["priority"]);
    expect(priorityOnly.similar).toEqual({ key: "match-key", taskId: "task-1" });

    const titleEdit = editPending(item, { title: "My title" }, NOW_ISO);
    expect(titleEdit.userEdited).toEqual(["title"]);
    expect(titleEdit).not.toHaveProperty("similar");
  });

  it("clears start when due or allDay changes on an event", () => {
    const item = makePending({
      kind: "event",
      start: "2027-01-20T14:00:00.000Z",
      due: "2027-01-20T16:00:00.000Z",
    });
    const moved = editPending(item, { due: "2027-01-25T16:00:00.000Z" }, NOW_ISO);
    expect(moved).not.toHaveProperty("start");
    expect(editPending(item, { title: "Renamed" }, NOW_ISO).start).toBe(item.start);
  });
});

describe("mergeIntoTask", () => {
  it("fills in only the details the task is missing", () => {
    const item = withSummary(
      makePending({ start: "2027-01-20T14:00:00.000Z" }),
      "- Solve all questions.",
    );
    const merged = mergeIntoTask(makeTask({ notes: "  " }), item, NOW_ISO);
    expect(merged).toEqual(
      makeTask({
        moduleId: item.moduleId,
        notes: "- Solve all questions.",
        due: item.due,
        start: item.start,
        canvasRefs: [item.ref],
        updatedAt: NOW_ISO,
      }),
    );
  });

  it("fills blank notes with the current summary", () => {
    const item = withSummary(makePending(), "- Do every question.");
    const task = makeTask({ moduleId: item.moduleId, due: item.due, notes: "  " });
    expect(mergeIntoTask(task, item, NOW_ISO).notes).toBe("- Do every question.");
  });

  it("leaves notes the user wrote alone", () => {
    const item = withSummary(makePending(), "- Do every question.");
    const task = makeTask({ notes: "Mine" });
    expect(mergeIntoTask(task, item, NOW_ISO).notes).toBe("Mine");
  });

  it("leaves notes blank without a summary", () => {
    const item = makePending();
    const task = makeTask({ moduleId: item.moduleId, due: item.due });
    const merged = mergeIntoTask(task, item, NOW_ISO);
    expect(merged.notes).toBe("");
    expect(merged.notes).not.toContain(item.notes);
  });

  it("keeps everything the task already has", () => {
    const task = makeTask({
      moduleId: "mod-other",
      notes: "Mine",
      due: "2027-02-01T15:59:00.000Z",
      allDay: true,
      priority: 1,
      status: "doing",
    });
    const item = makePending({ start: "2027-01-20T14:00:00.000Z" });
    expect(mergeIntoTask(task, item, NOW_ISO)).toEqual({
      ...task,
      canvasRefs: [item.ref],
      updatedAt: NOW_ISO,
    });
  });

  it("does not list the same ref twice", () => {
    const item = makePending();
    const task = makeTask({ canvasRefs: [item.ref] });
    expect(mergeIntoTask(task, item, NOW_ISO).canvasRefs).toEqual([item.ref]);
  });

  it("marks an open task done when the merged Canvas item is already submitted", () => {
    const item = makePending({ submitted: true });
    const merged = mergeIntoTask(makeTask({ status: "todo" }), item, NOW_ISO);
    expect(merged.status).toBe("done");
    expect(merged.completedAt).toBe(NOW_ISO);

    const alreadyDone = makeTask({ status: "done", completedAt: "2027-01-01T00:00:00.000Z" });
    expect(mergeIntoTask(alreadyDone, item, NOW_ISO).completedAt).toBe(alreadyDone.completedAt);
  });
});

describe("removeFilledDetails", () => {
  const item = makePending({ allDay: true });

  it("takes out what the merge filled in", () => {
    const before = makeTask({ source: "canvas", userEdited: ["title"] });
    const merged: Task = {
      ...mergeIntoTask(before, item, NOW_ISO),
      userEdited: ["title", "moduleId", "due"],
    };
    expect(removeFilledDetails(merged, before, item)).toEqual({
      ...before,
      canvasRefs: [item.ref],
      updatedAt: NOW_ISO,
    });
  });

  it("keeps a filled detail the user changed after the merge", () => {
    const before = makeTask();
    const merged = { ...mergeIntoTask(before, item, NOW_ISO), notes: "Changed" };
    const undone = removeFilledDetails(merged, before, item);
    expect(undone.notes).toBe("Changed");
    expect(undone.due).toBeNull();
    expect(undone.moduleId).toBeNull();
  });

  it("clears notes filled from a summary", () => {
    const summarised = withSummary(item, "- Do every question.");
    const before = makeTask({
      moduleId: summarised.moduleId,
      due: summarised.due,
      allDay: summarised.allDay,
      notes: "",
    });
    const merged = mergeIntoTask(before, summarised, NOW_ISO);
    expect(merged.notes).toBe("- Do every question.");
    expect(removeFilledDetails(merged, before, summarised).notes).toBe("");
  });

  it("keeps notes the user edited after the merge", () => {
    const summarised = withSummary(item, "- Do every question.");
    const before = makeTask({
      moduleId: summarised.moduleId,
      due: summarised.due,
      allDay: summarised.allDay,
      notes: "",
    });
    const merged = { ...mergeIntoTask(before, summarised, NOW_ISO), notes: "My notes" };
    expect(removeFilledDetails(merged, before, summarised).notes).toBe("My notes");
  });

  it("leaves details the task had before the merge", () => {
    const before = makeTask({ notes: item.notes, due: item.due, moduleId: item.moduleId });
    const merged = mergeIntoTask(before, item, NOW_ISO);
    expect(removeFilledDetails(merged, before, item)).toBe(merged);
  });

  it("reopens a task that was only marked done by merging a submitted item", () => {
    const submitted = makePending({ submitted: true });
    const before = makeTask({
      moduleId: submitted.moduleId,
      due: submitted.due,
      status: "doing",
    });
    const merged = mergeIntoTask(before, submitted, NOW_ISO);
    expect(merged.status).toBe("done");

    const undone = removeFilledDetails(merged, before, submitted);
    expect(undone.status).toBe("doing");
    expect(undone).not.toHaveProperty("completedAt");

    const reopenedByUser = { ...merged, status: "todo" as const, completedAt: null };
    expect(removeFilledDetails(reopenedByUser, before, submitted).status).toBe("todo");
  });
});

describe("pendingWithoutModule", () => {
  it("keeps matching items but clears the module and the module edit", () => {
    const item = makePending({
      moduleId: "mod-cs2040s",
      userEdited: ["title", "moduleId"],
      similar: { key: "match-key", taskId: "task-1" },
    });
    const result = pendingWithoutModule([item], "mod-cs2040s", NOW_ISO);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: item.id,
      moduleId: null,
      title: item.title,
      userEdited: ["title"],
      updatedAt: NOW_ISO,
    });
    expect(result[0]).not.toHaveProperty("similar");
  });

  it("drops userEdited when moduleId was the only edit", () => {
    const item = makePending({ userEdited: ["moduleId"] });
    const result = pendingWithoutModule([item], "mod-cs2040s", NOW_ISO);
    expect(result).toHaveLength(1);
    expect(result[0]).not.toHaveProperty("userEdited");
  });
});

describe("findSuggestedTask", () => {
  it("finds a task by its own id first", () => {
    const direct = makeTask({ id: "canvas_assignment_1001" });
    const linked = makeTask({
      id: "manual-task",
      canvasRefs: ["canvas:assignment:1001"],
    });
    expect(findSuggestedTask([linked, direct], "canvas_assignment_1001")).toBe(direct);
  });

  it("falls back to a task linked to the Canvas ref", () => {
    const linked = makeTask({
      id: "manual-task",
      canvasRefs: ["canvas:assignment:1001"],
    });
    const taskId = idFromSourceRef("canvas:assignment:1001");
    expect(findSuggestedTask([makeTask({ id: "other" }), linked], taskId)).toBe(linked);
  });

  it("returns undefined when nothing matches", () => {
    expect(findSuggestedTask([makeTask()], "missing")).toBeUndefined();
  });
});
