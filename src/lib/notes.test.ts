import { describe, expect, it } from "vitest";
import type { Note, Task } from "@/lib/types";
import {
  linkTask,
  linkedTasks,
  noteTitle,
  notesForTask,
  padId,
  unlinkTask,
  noteFileName,
} from "@/lib/notes";

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: "note-1",
    semesterId: "sem-1",
    moduleId: "mod-cs2040s",
    kind: "note",
    title: "Note",
    body: "",
    week: null,
    taskIds: [],
    createdAt: "2027-01-14T00:00:00.000Z",
    updatedAt: "2027-01-14T00:00:00.000Z",
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: "mod-cs2040s",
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

describe("padId", () => {
  it("derives a stable pad id from the module id", () => {
    expect(padId("mod-1")).toBe("pad-mod-1");
  });
});

describe("noteTitle", () => {
  it("falls back for blank titles and keeps non-blank titles", () => {
    expect(noteTitle({ title: "  " })).toBe("Untitled note");
    expect(noteTitle({ title: "Cheat sheet" })).toBe("Cheat sheet");
  });
});

describe("linkTask", () => {
  it("appends a new link and keeps existing order", () => {
    expect(linkTask(["task-1", "task-2"], "task-3")).toEqual([
      "task-1",
      "task-2",
      "task-3",
    ]);
  });

  it("does not add duplicates", () => {
    expect(linkTask(["task-1", "task-2"], "task-2")).toEqual(["task-1", "task-2"]);
    expect(linkTask(["task-1", "task-1"], "task-2")).toEqual(["task-1", "task-2"]);
  });

  it("does not mutate the input", () => {
    const input = ["task-1"];
    const result = linkTask(input, "task-2");
    expect(input).toEqual(["task-1"]);
    expect(result).not.toBe(input);
  });
});

describe("unlinkTask", () => {
  it("removes the link and keeps the order of the rest", () => {
    expect(unlinkTask(["task-1", "task-2", "task-3"], "task-2")).toEqual([
      "task-1",
      "task-3",
    ]);
  });

  it("removes every occurrence and leaves missing ids unchanged", () => {
    expect(unlinkTask(["task-1", "task-2", "task-1"], "task-1")).toEqual(["task-2"]);
    expect(unlinkTask(["task-1"], "task-9")).toEqual(["task-1"]);
  });

  it("does not mutate the input", () => {
    const input = ["task-1", "task-2"];
    const result = unlinkTask(input, "task-1");
    expect(input).toEqual(["task-1", "task-2"]);
    expect(result).not.toBe(input);
  });
});

describe("notesForTask", () => {
  it("returns only kind note notes whose taskIds include the task", () => {
    const notes = [
      makeNote({ id: "note-a", taskIds: ["task-1"] }),
      makeNote({ id: "note-b", taskIds: ["task-2"] }),
      makeNote({ id: "pad-a", kind: "pad", taskIds: ["task-1"] }),
      makeNote({ id: "note-c", taskIds: ["task-1", "task-2"] }),
    ];
    expect(notesForTask(notes, "task-1").map((note) => note.id)).toEqual([
      "note-a",
      "note-c",
    ]);
  });

  it("returns an empty list when nothing is linked", () => {
    expect(notesForTask([makeNote()], "task-9")).toEqual([]);
  });

  it("accepts a task object as well as an id", () => {
    const task = makeTask({ id: "task-1" });
    expect(notesForTask([makeNote({ taskIds: ["task-1"] })], task)).toHaveLength(1);
  });
});

describe("linkedTasks", () => {
  it("returns linked tasks in link order, skipping missing ids", () => {
    const taskA = makeTask({ id: "task-a", title: "A" });
    const taskB = makeTask({ id: "task-b", title: "B" });
    const taskC = makeTask({ id: "task-c", title: "C" });
    const note = makeNote({ taskIds: ["task-c", "deleted-task", "task-a", "task-c"] });

    expect(
      linkedTasks(note, [taskA, taskB, taskC]).map((task) => task.id),
    ).toEqual(["task-c", "task-a"]);
  });

  it("accepts a bare list of task ids", () => {
    const taskA = makeTask({ id: "task-a" });
    expect(linkedTasks(["task-a", "missing"], [taskA]).map((task) => task.id)).toEqual([
      "task-a",
    ]);
  });

  it("returns an empty list when only deleted tasks remain", () => {
    expect(linkedTasks(makeNote({ taskIds: ["deleted"] }), [makeTask()])).toEqual([]);
  });
});

describe("noteFileName", () => {
  it("keeps a normal title and adds .md", () => {
    expect(noteFileName("Week 3 lecture")).toBe("Week 3 lecture.md");
  });
  it("strips characters filesystems reject", () => {
    expect(noteFileName('../a/b: "c"?')).toBe("a b c.md");
  });
  it("falls back when nothing is left", () => {
    expect(noteFileName("  /// ")).toBe("Untitled note.md");
  });
});

describe("noteFileName truncation", () => {
  it("never cuts an emoji in half", () => {
    const title = `${"a".repeat(99)}\u{1F600}tail`;
    expect(noteFileName(title)).toBe(`${"a".repeat(99)}\u{1F600}.md`);
  });
});
