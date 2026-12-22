import { describe, expect, it } from "vitest";
import type { CanvasPendingItem, Task } from "@/lib/types";
import type { Note } from "@/lib/types";
import {
  cloneSettings,
  emptyData,
  mergeSettings,
  normalizeTask,
  parseCanvasPending,
  parseCanvasPendingList,
  parseNote,
  parseNoteList,
  settingsForBackup,
  settingsFromBackup,
} from "./backend";

describe("mergeSettings announcement watcher fields", () => {
  it("keeps valid ids and inbox entries, drops malformed ones", () => {
    const merged = mergeSettings({
      canvas: {
        seenAnnouncementIds: [1, "2", 3],
        announcementInbox: [
          { id: "9:0", announcementId: 9, createdAt: "2027-01-01T00:00:00Z", type: "update", taskId: "t1", newDue: "2027-02-01T23:59:00+08:00" },
          { id: "9:1", announcementId: 9, createdAt: "2027-01-01T00:00:00Z", type: "create", title: "Quiz", kind: "nope", due: "2027-02-01T23:59:00+08:00" },
          { type: "update" },
        ],
      },
    });
    expect(merged.canvas.seenAnnouncementIds).toEqual([1, 3]);
    expect(merged.canvas.announcementInbox).toHaveLength(1);
    expect(merged.canvas.announcementInbox?.[0]).toMatchObject({ type: "update", taskId: "t1", allDay: false });
  });
  it("leaves the fields out when never stored", () => {
    const merged = mergeSettings({ canvas: {} });
    expect(merged.canvas.seenAnnouncementIds).toBeUndefined();
    expect(merged.canvas.announcementInbox).toBeUndefined();
  });

  it("strips unsafe htmlUrl schemes from stored inbox entries", () => {
    const merged = mergeSettings({
      canvas: {
        announcementInbox: [
          {
            id: "9:0",
            announcementId: 9,
            htmlUrl: "javascript:alert(1)",
            createdAt: "2027-01-01T00:00:00Z",
            type: "create",
            title: "Quiz",
            kind: "quiz",
            due: "2027-02-01T23:59:00+08:00",
          },
        ],
      },
    });
    expect(merged.canvas.announcementInbox?.[0]?.htmlUrl).toBe("");
  });
});

describe("mergeSettings note editing mode", () => {
  it("keeps a valid mode and falls back to live preview", () => {
    expect(mergeSettings({ noteEditingMode: "plain" }).noteEditingMode).toBe("plain");
    expect(mergeSettings({}).noteEditingMode).toBe("live");
    expect(mergeSettings({ noteEditingMode: "rich" }).noteEditingMode).toBe("live");
  });
});

describe("mergeSettings note heading font", () => {
  it("keeps a valid font and falls back to mono", () => {
    expect(mergeSettings({ noteHeadingFont: "sans" }).noteHeadingFont).toBe("sans");
    expect(mergeSettings({}).noteHeadingFont).toBe("mono");
    expect(mergeSettings({ noteHeadingFont: "serif" }).noteHeadingFont).toBe("mono");
  });
});

describe("excludedRefs and userEdited", () => {
  it("round-trips excludedRefs as a copy, strings only", () => {
    const merged = mergeSettings({ canvas: { excludedRefs: ["a", 2, "b"] } });
    expect(merged.canvas.excludedRefs).toEqual(["a", "b"]);
    const clone = cloneSettings(merged);
    expect(clone.canvas.excludedRefs).toEqual(["a", "b"]);
    expect(clone.canvas.excludedRefs).not.toBe(merged.canvas.excludedRefs);
    expect(mergeSettings({}).canvas.excludedRefs).toBeUndefined();
  });

  it("keeps a valid userEdited and drops bad entries", () => {
    const task = (userEdited: unknown) => ({ id: "t", userEdited }) as unknown as Task;
    const valid = task(["due", "title"]);
    expect(normalizeTask(valid)).toBe(valid);
    expect(normalizeTask(task(["title", "nope"])).userEdited).toEqual(["title"]);
    for (const bad of [[], "title", ["nope"], null]) {
      expect("userEdited" in normalizeTask(task(bad))).toBe(false);
    }
  });

  it("keeps valid canvasRefs, strips non-strings and drops an empty list", () => {
    const task = (canvasRefs: unknown) => ({ id: "t", canvasRefs }) as unknown as Task;
    const valid = task(["canvas:assignment:1", "canvas:event:2"]);
    expect(normalizeTask(valid)).toBe(valid);
    expect(normalizeTask(task(["canvas:assignment:1", 2])).canvasRefs).toEqual([
      "canvas:assignment:1",
    ]);
    for (const bad of [[], [1, null], "canvas:assignment:1", null]) {
      expect("canvasRefs" in normalizeTask(task(bad))).toBe(false);
    }
  });
});

describe("parseCanvasPending", () => {
  const full: CanvasPendingItem = {
    id: "canvas_assignment_7",
    ref: "canvas:assignment:7",
    courseId: 101,
    semesterId: "sem-1",
    moduleId: "mod-1",
    title: "Problem Set 1",
    notes: "Show all working.",
    kind: "assignment",
    priority: 2,
    due: "2027-02-01T23:59:00+08:00",
    allDay: false,
    start: "2027-02-01T18:00:00+08:00",
    submitted: true,
    userEdited: ["title", "due"],
    similar: { key: "match-1", taskId: "task-1" },
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-02T00:00:00.000Z",
  };

  it("round-trips a full item", () => {
    expect(parseCanvasPending(full)).toEqual(full);
  });

  it("drops malformed items and unknown kinds", () => {
    expect(parseCanvasPending(null)).toBeNull();
    expect(parseCanvasPending("nope")).toBeNull();
    expect(parseCanvasPending({ id: "x" })).toBeNull();
    expect(parseCanvasPending({ ...full, kind: "essay" })).toBeNull();
    expect(
      parseCanvasPendingList([full, { ...full, title: undefined }, { ...full, kind: "essay" }, 4]),
    ).toEqual([full]);
  });

  it("round-trips a summary, including empty text", () => {
    const summary = { key: "desc-1", text: "- Show all working." };
    expect(parseCanvasPending({ ...full, summary })).toEqual({ ...full, summary });
    const empty = { key: "desc-2", text: "" };
    expect(parseCanvasPending({ ...full, summary: empty })).toEqual({ ...full, summary: empty });
  });

  it("drops a malformed summary", () => {
    const badSummaries: unknown[] = [
      null,
      "nope",
      [],
      { text: "Point" },
      { key: "desc-1" },
      { key: "desc-1", text: 5 },
      { key: "", text: "Point" },
      { key: 5, text: "Point" },
    ];
    for (const summary of badSummaries) {
      const item = parseCanvasPending({ ...full, summary });
      expect(item).not.toBeNull();
      expect(item).not.toHaveProperty("summary");
    }
  });

  it("treats an undefined list as empty", () => {
    expect(parseCanvasPendingList(undefined)).toEqual([]);
  });
});

describe("parseNote", () => {
  const full: Note = {
    id: "note-1",
    semesterId: "sem-1",
    moduleId: "mod-1",
    kind: "note",
    title: "Grading breakdown",
    body: "## Split\n- PS: 20%\n- Final: 50%",
    week: 4,
    taskIds: ["task-1", "task-2"],
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-02T00:00:00.000Z",
  };

  it("round-trips a full note and a pad", () => {
    expect(parseNote(full)).toEqual(full);
    const pad: Note = { ...full, kind: "pad", title: "", week: null, taskIds: [] };
    expect(parseNote(pad)).toEqual(pad);
  });

  it("defaults optional fields and unknown kinds", () => {
    const parsed = parseNote({
      id: "n1",
      semesterId: "sem-1",
      moduleId: "mod-1",
      kind: "essay",
      createdAt: "2027-01-01T00:00:00.000Z",
    });
    expect(parsed).toEqual({
      id: "n1",
      semesterId: "sem-1",
      moduleId: "mod-1",
      kind: "note",
      title: "",
      body: "",
      week: null,
      taskIds: [],
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    });
  });

  it("keeps only finite numeric weeks and string task ids", () => {
    expect(parseNote({ ...full, week: Infinity })?.week).toBeNull();
    expect(parseNote({ ...full, week: "4" })?.week).toBeNull();
    expect(parseNote({ ...full, taskIds: ["a", 2, null, "b"] })?.taskIds).toEqual(["a", "b"]);
    expect(parseNote({ ...full, taskIds: "t1" })?.taskIds).toEqual([]);
    expect(parseNote({ ...full, title: 5, body: null })?.title).toBe("");
    expect(parseNote({ ...full, body: null })?.body).toBe("");
  });

  it("drops malformed notes missing string ids", () => {
    expect(parseNote(null)).toBeNull();
    expect(parseNote("nope")).toBeNull();
    expect(parseNote({ semesterId: "sem-1", moduleId: "mod-1" })).toBeNull();
    expect(parseNote({ id: "n1", moduleId: "mod-1" })).toBeNull();
    expect(parseNote({ id: "n1", semesterId: "sem-1" })).toBeNull();
    expect(parseNote({ ...full, id: 1 })).toBeNull();
    expect(parseNote({ ...full, semesterId: 2 })).toBeNull();
    expect(parseNote({ ...full, moduleId: null })).toBeNull();
    expect(
      parseNoteList([full, { ...full, id: undefined }, { ...full, semesterId: 2 }, 4]),
    ).toEqual([full]);
  });

  it("treats an undefined list as empty", () => {
    expect(parseNoteList(undefined)).toEqual([]);
  });
});

describe("emptyData", () => {
  it("includes an empty notes list", () => {
    expect(emptyData().notes).toEqual([]);
  });
});

describe("backup Canvas token", () => {
  const live = mergeSettings({ canvas: { token: "test-token" } });

  it("is stripped on export without touching live settings", () => {
    expect(settingsForBackup(live).canvas.token).toBeNull();
    expect(live.canvas.token).toBe("test-token");
  });

  it("keeps the current token on import unless the backup has one", () => {
    expect(settingsFromBackup(settingsForBackup(live), live).canvas.token).toBe("test-token");
    const old = mergeSettings({ canvas: { token: "old-token" } });
    expect(settingsFromBackup(old, live).canvas.token).toBe("old-token");
    const elsewhere = mergeSettings({ canvas: { baseUrl: "https://other.example" } });
    expect(settingsFromBackup(elsewhere, live).canvas.token).toBeNull();
  });
});
