import { describe, expect, it } from "vitest";
import type { AnnouncementChange } from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import {
  ANNOUNCEMENT_CUE_RE,
  appendSeen,
  buildSuggestions,
  mergeInbox,
  mightChangeDates,
  pickAnnouncements,
  suggestionToNewTask,
  taskContextFor,
} from "@/lib/ai/announcementWatch";
import { combineDateTime } from "@/lib/dates";
import type {
  AnnouncementSuggestion,
  CanvasAnnouncementDTO,
  Semester,
  Task,
} from "@/lib/types";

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
    createdAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

const SEM = makeSem();

// Friday 15 Jan 2027, 14:00 local (SGT).
const NOW = new Date(2027, 0, 15, 14, 0);
const at = (date: string, time = "23:59") => combineDateTime(date, time);

function makeAnnouncement(
  overrides: Partial<CanvasAnnouncementDTO> = {},
): CanvasAnnouncementDTO {
  return {
    id: 1,
    courseId: 100,
    title: "Deadline extended",
    message: "The deadline for Problem Set 3 has been extended.",
    postedAt: "2027-01-15T10:00:00+08:00",
    htmlUrl: "https://canvas.nus.edu.sg/courses/100/announcements/1",
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: "mod-cs2040s",
    title: "Problem Set 3",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 3,
    due: at("2027-01-29"),
    allDay: true,
    subtasks: [],
    source: "manual",
    createdAt: "2026-12-01T00:00:00+08:00",
    updatedAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

describe("ANNOUNCEMENT_CUE_RE / mightChangeDates", () => {
  it("exports the cue regex", () => {
    expect(ANNOUNCEMENT_CUE_RE).toBeInstanceOf(RegExp);
    expect(ANNOUNCEMENT_CUE_RE.test("Deadline extended")).toBe(true);
  });

  it("matches cue words in the message", () => {
    const messages = [
      "The deadline is soon",
      "This is due Friday",
      "Lab extended by a week",
      "Postponed until further notice",
      "We rescheduled the session",
      "A slight delay",
      "Class is moved to another room",
      "Rooms shifted",
      "Quiz 2 is coming",
      "Exam details",
      "Midterm grades",
      "Test results",
      "Assessment schedule",
      "Submission link",
      "Please submit early",
      "See you in week 8",
      "Recess is next",
      "Reading week starts",
    ];
    for (const message of messages) {
      expect(mightChangeDates(makeAnnouncement({ title: "Notice", message }))).toBe(true);
    }
  });

  it("matches cue words in the title", () => {
    expect(
      mightChangeDates(makeAnnouncement({ title: "Deadline update", message: "See Canvas." })),
    ).toBe(true);
  });

  it("matches dates without a cue word", () => {
    const messages = [
      "Join us on 3 Feb for the lab",
      "Join us on Feb 3 for the lab",
      "Join us on 03/02",
      "Join us on 3/2/2027",
      "Join us on Friday",
      "Join us on Tue",
      "Join us tomorrow",
    ];
    for (const message of messages) {
      expect(mightChangeDates(makeAnnouncement({ title: "Notice", message }))).toBe(true);
    }
  });

  it("returns false for ordinary announcements", () => {
    expect(
      mightChangeDates(
        makeAnnouncement({
          title: "Welcome to CS2040S",
          message: "Slides and recordings are on Canvas. Office hours are in COM1.",
        }),
      ),
    ).toBe(false);
  });

  it("does not match cue words inside other words", () => {
    expect(
      mightChangeDates(
        makeAnnouncement({
          title: "Contest results",
          message: "The latest notes are attached.",
        }),
      ),
    ).toBe(false);
  });
});

describe("pickAnnouncements", () => {
  it("skips ids already in seen", () => {
    const all = [
      makeAnnouncement({ id: 1 }),
      makeAnnouncement({ id: 2 }),
    ];
    const { toAnalyse, markSeen } = pickAnnouncements(all, [1], NOW);
    expect(toAnalyse.map((a) => a.id)).toEqual([2]);
    expect(markSeen).toEqual([2]);
  });

  it("on first run marks announcements older than 7 days seen without analysis", () => {
    const stale = makeAnnouncement({
      id: 1,
      postedAt: "2027-01-08T13:59:00+08:00", // 7 days + 1 minute before NOW
    });
    const boundary = makeAnnouncement({
      id: 2,
      postedAt: "2027-01-08T14:00:00+08:00", // exactly 7 days before NOW
    });
    const { toAnalyse, markSeen } = pickAnnouncements([stale, boundary], undefined, NOW);
    expect(toAnalyse.map((a) => a.id)).toEqual([2]);
    expect(markSeen.sort()).toEqual([1, 2]);
  });

  it("does not apply the 7-day first-run cutoff once seen is defined", () => {
    const old = makeAnnouncement({ id: 1, postedAt: "2026-12-01T10:00:00+08:00" });
    const { toAnalyse, markSeen } = pickAnnouncements([old], [], NOW);
    expect(toAnalyse.map((a) => a.id)).toEqual([1]);
    expect(markSeen).toEqual([1]);
  });

  it("marks announcements failing mightChangeDates as seen", () => {
    const plain = makeAnnouncement({
      id: 1,
      title: "Welcome",
      message: "Slides are on Canvas.",
    });
    const cue = makeAnnouncement({ id: 2 });
    const result = pickAnnouncements([plain, cue], [], NOW);
    expect(result.toAnalyse.map((a) => a.id)).toEqual([2]);
    expect(result.markSeen).toEqual([1, 2]);
  });

  it("analyses the newest announcementsPerSync and leaves older ones unmarked", () => {
    const total = AI_LIMITS.announcementsPerSync + 2;
    const all = Array.from({ length: total }, (_, i) =>
      makeAnnouncement({
        id: i + 1,
        postedAt: new Date(2027, 0, 10 + i, 10, 0).toISOString(),
      }),
    );
    const { toAnalyse, markSeen } = pickAnnouncements(all, [], NOW);
    const newest = all.slice(2); // ids 3..8
    expect(toAnalyse.map((a) => a.id)).toEqual(
      newest.map((a) => a.id).sort((a, b) => b - a),
    );
    expect(markSeen).toEqual(newest.map((a) => a.id).sort((a, b) => a - b));
    expect(markSeen).not.toContain(1);
    expect(markSeen).not.toContain(2);
  });

  it("marks stale, non-cue and selected announcements together without duplicates", () => {
    const all = [
      makeAnnouncement({ id: 1, postedAt: "2026-12-01T10:00:00+08:00" }), // stale on first run
      makeAnnouncement({ id: 2, title: "Welcome", message: "Slides on Canvas." }),
      makeAnnouncement({ id: 3, postedAt: "2027-01-14T10:00:00+08:00" }),
    ];
    const { toAnalyse, markSeen } = pickAnnouncements(all, undefined, NOW);
    expect(toAnalyse.map((a) => a.id)).toEqual([3]);
    expect(markSeen).toEqual([1, 2, 3]);
  });
});

describe("taskContextFor", () => {
  it("keeps only the module's unfinished tasks", () => {
    const tasks = [
      makeTask({ id: "a", status: "todo" }),
      makeTask({ id: "b", status: "doing" }),
      makeTask({ id: "c", status: "done" }),
      makeTask({ id: "d", moduleId: "mod-other" }),
      makeTask({ id: "e", moduleId: null }),
    ];
    expect(taskContextFor(tasks, "mod-cs2040s").map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("includes every module's tasks when moduleId is null", () => {
    const tasks = [
      makeTask({ id: "a", moduleId: "mod-cs2040s" }),
      makeTask({ id: "b", moduleId: "mod-other" }),
      makeTask({ id: "c", moduleId: null }),
      makeTask({ id: "d", moduleId: "mod-other", status: "done" }),
    ];
    expect(taskContextFor(tasks, null).map((t) => t.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("sorts by due ascending with null dues last", () => {
    const tasks = [
      makeTask({ id: "none-a", due: null }),
      makeTask({ id: "late", due: at("2027-03-01") }),
      makeTask({ id: "none-b", due: null }),
      makeTask({ id: "early", due: at("2027-02-01") }),
      makeTask({ id: "tie", due: at("2027-02-01") }),
    ];
    expect(taskContextFor(tasks, "mod-cs2040s").map((t) => t.id)).toEqual([
      "early",
      "tie",
      "late",
      "none-a",
      "none-b",
    ]);
  });

  it("maps only the context fields", () => {
    const task = makeTask({ id: "a", title: "Lab 2", kind: "lab", due: at("2027-02-01", "10:00") });
    expect(taskContextFor([task], "mod-cs2040s")).toEqual([
      { id: "a", title: "Lab 2", kind: "lab", due: at("2027-02-01", "10:00") },
    ]);
  });

  it("caps the result at announcementMaxTasks", () => {
    const tasks = Array.from({ length: AI_LIMITS.announcementMaxTasks + 5 }, (_, i) =>
      makeTask({
        id: `task-${i}`,
        due: at("2027-02-01", `${String(8 + Math.floor(i / 6)).padStart(2, "0")}:${String((i % 6) * 10).padStart(2, "0")}`),
      }),
    );
    const result = taskContextFor(tasks, "mod-cs2040s");
    expect(result).toHaveLength(AI_LIMITS.announcementMaxTasks);
    expect(result[0].id).toBe("task-0");
    expect(result.map((t) => t.id)).not.toContain(`task-${AI_LIMITS.announcementMaxTasks}`);
  });
});

describe("buildSuggestions", () => {
  const announcement = makeAnnouncement({
    id: 42,
    title: "Problem Set 3 deadline update",
    htmlUrl: "https://canvas.nus.edu.sg/courses/100/announcements/42",
  });

  function ctx(overrides: Partial<Parameters<typeof buildSuggestions>[1]> = {}) {
    return {
      announcement,
      moduleId: "mod-cs2040s",
      tasks: [makeTask()],
      semester: SEM,
      now: NOW,
      ...overrides,
    };
  }

  it("builds an update suggestion and resolves the new date", () => {
    const changes: AnnouncementChange[] = [
      {
        type: "update",
        taskId: "task-1",
        newDate: { type: "absolute", date: "2027-02-05" },
        reason: "Deadline extended",
        quote: "The deadline has been extended to 5 Feb.",
      },
    ];
    const [s] = buildSuggestions(changes, ctx());
    expect(s).toEqual({
      id: "42:0",
      announcementId: 42,
      announcementTitle: "Problem Set 3 deadline update",
      htmlUrl: "https://canvas.nus.edu.sg/courses/100/announcements/42",
      moduleId: "mod-cs2040s",
      quote: "The deadline has been extended to 5 Feb.",
      createdAt: NOW.toISOString(),
      type: "update",
      taskId: "task-1",
      taskTitle: "Problem Set 3",
      oldDue: at("2027-01-29"),
      newDue: at("2027-02-05"),
      allDay: true,
      reason: "Deadline extended",
    });
  });

  it("builds a create suggestion", () => {
    const changes: AnnouncementChange[] = [
      {
        type: "create",
        title: "Quiz 2",
        kind: "quiz",
        date: { type: "absolute", date: "2027-02-10", time: "09:00" },
        quote: "Quiz 2 will be held on 10 Feb at 9am.",
      },
    ];
    const [s] = buildSuggestions(changes, ctx());
    expect(s).toEqual({
      id: "42:0",
      announcementId: 42,
      announcementTitle: "Problem Set 3 deadline update",
      htmlUrl: "https://canvas.nus.edu.sg/courses/100/announcements/42",
      moduleId: "mod-cs2040s",
      quote: "Quiz 2 will be held on 10 Feb at 9am.",
      createdAt: NOW.toISOString(),
      type: "create",
      title: "Quiz 2",
      kind: "quiz",
      due: at("2027-02-10", "09:00"),
      allDay: false,
    });
  });

  it("resolves teachingWeek dates with the semester and drops them without one", () => {
    const change: AnnouncementChange = {
      type: "create",
      title: "Quiz 2",
      kind: "quiz",
      date: { type: "teachingWeek", week: 3, day: 5 },
      quote: "Quiz in week 3.",
    };
    expect(buildSuggestions([change], ctx())[0]).toMatchObject({
      due: at("2027-01-29"),
      allDay: true,
    });
    expect(buildSuggestions([change], ctx({ semester: null }))).toEqual([]);
  });

  it("drops unresolvable dates", () => {
    const changes: AnnouncementChange[] = [
      {
        type: "create",
        title: "Unknown",
        kind: "todo",
        date: { type: "unknown" },
        quote: "Somewhere soon.",
      },
      {
        type: "create",
        title: "Bad week",
        kind: "quiz",
        date: { type: "teachingWeek", week: 99, day: 1 },
        quote: "Week 99.",
      },
    ];
    expect(buildSuggestions(changes, ctx())).toEqual([]);
  });

  it("drops updates for tasks that are not in the context", () => {
    const changes: AnnouncementChange[] = [
      {
        type: "update",
        taskId: "missing-task",
        newDate: { type: "absolute", date: "2027-02-05" },
        reason: "Deadline extended",
        quote: "Extended.",
      },
    ];
    expect(buildSuggestions(changes, ctx())).toEqual([]);
  });

  it("drops updates whose new due equals the current due to the minute", () => {
    const changes: AnnouncementChange[] = [
      {
        type: "update",
        taskId: "task-1",
        newDate: { type: "absolute", date: "2027-01-29" }, // resolves to 23:59, same as task
        reason: "Deadline extended",
        quote: "Still 29 Jan.",
      },
    ];
    expect(buildSuggestions(changes, ctx())).toEqual([]);
  });

  it("keeps an update whose new due differs by a minute", () => {
    const task = makeTask({ due: at("2027-01-29", "23:58") });
    const changes: AnnouncementChange[] = [
      {
        type: "update",
        taskId: "task-1",
        newDate: { type: "absolute", date: "2027-01-29", time: "23:59" },
        reason: "Deadline extended",
        quote: "Now at 23:59.",
      },
    ];
    expect(buildSuggestions(changes, ctx({ tasks: [task] }))).toHaveLength(1);
  });

  it("keeps an update for a task that currently has no due date", () => {
    const task = makeTask({ due: null });
    const changes: AnnouncementChange[] = [
      {
        type: "update",
        taskId: "task-1",
        newDate: { type: "absolute", date: "2027-02-05", time: "12:00" },
        reason: "Deadline set",
        quote: "Due 5 Feb 12:00.",
      },
    ];
    const [s] = buildSuggestions(changes, ctx({ tasks: [task] }));
    expect(s).toMatchObject({ type: "update", oldDue: null, newDue: at("2027-02-05", "12:00") });
  });

  it("anchors relative dates to postedAt rather than now and strips unsafe htmlUrl", () => {
    const postedMonday = makeAnnouncement({
      id: 55,
      postedAt: "2027-01-11T10:00:00+08:00", // Monday
      htmlUrl: "javascript:alert(1)",
    });
    const changes: AnnouncementChange[] = [
      {
        type: "create",
        title: "Pop quiz",
        kind: "quiz",
        date: { type: "relative", days: 1 },
        quote: "Quiz tomorrow.",
      },
    ];
    // NOW is Friday 15 Jan 2027, so relative +1 should resolve to Tuesday 12 Jan (postedAt + 1), not Saturday 16 Jan.
    const [s] = buildSuggestions(changes, ctx({ announcement: postedMonday }));
    expect(s).toMatchObject({
      htmlUrl: "",
      due: at("2027-01-12"),
    });
  });

  it("keeps the original change index in ids after dropping earlier changes", () => {
    const changes: AnnouncementChange[] = [
      {
        type: "create",
        title: "Bad",
        kind: "todo",
        date: { type: "unknown" },
        quote: "Unknown.",
      },
      {
        type: "create",
        title: "Good",
        kind: "todo",
        date: { type: "absolute", date: "2027-02-01" },
        quote: "On 1 Feb.",
      },
      {
        type: "create",
        title: "Also good",
        kind: "todo",
        date: { type: "absolute", date: "2027-02-02" },
        quote: "On 2 Feb.",
      },
    ];
    expect(buildSuggestions(changes, ctx()).map((s) => s.id)).toEqual(["42:1", "42:2"]);
  });
});

function makeSuggestion(
  id: string,
  overrides: Partial<AnnouncementSuggestion> = {},
): AnnouncementSuggestion {
  return {
    id,
    announcementId: 1,
    announcementTitle: "Announcement",
    htmlUrl: "https://canvas.nus.edu.sg/courses/100/announcements/1",
    moduleId: "mod-cs2040s",
    quote: "Quote.",
    createdAt: "2027-01-15T06:00:00.000Z",
    type: "create",
    title: `Task ${id}`,
    kind: "todo",
    due: at("2027-02-01"),
    allDay: true,
    ...overrides,
  } as AnnouncementSuggestion;
}

function makeUpdate(
  id: string,
  taskId: string,
  overrides: Partial<AnnouncementSuggestion> = {},
): AnnouncementSuggestion {
  return {
    id,
    announcementId: 1,
    announcementTitle: "Announcement",
    htmlUrl: "https://canvas.nus.edu.sg/courses/100/announcements/1",
    moduleId: "mod-cs2040s",
    quote: "Quote.",
    createdAt: "2027-01-15T06:00:00.000Z",
    type: "update",
    taskId,
    taskTitle: "Task",
    oldDue: at("2027-01-29"),
    newDue: at("2027-02-05"),
    allDay: true,
    reason: "Extended",
    ...overrides,
  } as AnnouncementSuggestion;
}

describe("appendSeen", () => {
  it("starts from undefined", () => {
    expect(appendSeen(undefined, [1, 2])).toEqual([1, 2]);
  });

  it("appends without duplicates, keeping order", () => {
    expect(appendSeen([1, 2], [2, 3, 1, 4])).toEqual([1, 2, 3, 4]);
  });

  it("keeps the last seenAnnouncementsMax ids", () => {
    const count = AI_LIMITS.seenAnnouncementsMax + 5;
    const ids = Array.from({ length: count }, (_, i) => i + 1);
    const result = appendSeen([], ids);
    expect(result).toHaveLength(AI_LIMITS.seenAnnouncementsMax);
    expect(result[0]).toBe(6);
    expect(result[result.length - 1]).toBe(count);
  });

  it("trims an existing seen list that is over the limit", () => {
    const count = AI_LIMITS.seenAnnouncementsMax + 2;
    const existing = Array.from({ length: count }, (_, i) => i + 1);
    const result = appendSeen(existing, []);
    expect(result).toHaveLength(AI_LIMITS.seenAnnouncementsMax);
    expect(result[0]).toBe(3);
  });
});

describe("mergeInbox", () => {
  it("returns added from an undefined inbox", () => {
    const added = [makeSuggestion("1:0")];
    expect(mergeInbox(undefined, added)).toEqual(added);
  });

  it("drops added ids already present in the inbox", () => {
    const existing = [makeSuggestion("1:0"), makeSuggestion("1:1")];
    const added = [makeSuggestion("1:1"), makeSuggestion("1:2")];
    expect(mergeInbox(existing, added).map((s) => s.id)).toEqual(["1:0", "1:1", "1:2"]);
  });

  it("drops duplicate added ids within the same batch", () => {
    const added = [makeSuggestion("1:0"), makeSuggestion("1:0")];
    expect(mergeInbox([], added).map((s) => s.id)).toEqual(["1:0"]);
  });

  it("replaces an older pending update for the same task", () => {
    const existing = [
      makeSuggestion("1:0"),
      makeUpdate("1:1", "task-1", { newDue: at("2027-02-05") }),
      makeUpdate("1:2", "task-2", { newDue: at("2027-02-06") }),
    ];
    const newer = makeUpdate("2:0", "task-1", { newDue: at("2027-02-10") });
    const result = mergeInbox(existing, [newer]);
    expect(result.map((s) => s.id)).toEqual(["1:0", "1:2", "2:0"]);
    const update = result.find((s) => s.type === "update" && s.taskId === "task-1");
    expect(update).toMatchObject({ id: "2:0", newDue: at("2027-02-10") });
  });

  it("keeps only the newer of two updates for the same task in one batch", () => {
    const first = makeUpdate("2:0", "task-1", { newDue: at("2027-02-05") });
    const second = makeUpdate("2:1", "task-1", { newDue: at("2027-02-10") });
    const result = mergeInbox([], [first, second]);
    expect(result.map((s) => s.id)).toEqual(["2:1"]);
  });

  it("does not replace create suggestions for the same task", () => {
    const existing = [makeSuggestion("1:0")];
    const added = [makeSuggestion("2:0")];
    expect(mergeInbox(existing, added).map((s) => s.id)).toEqual(["1:0", "2:0"]);
  });

  it("keeps only the last inboxMax suggestions", () => {
    const count = AI_LIMITS.inboxMax + 5;
    const added = Array.from({ length: count }, (_, i) => makeSuggestion(`1:${i}`));
    const result = mergeInbox([], added);
    expect(result).toHaveLength(AI_LIMITS.inboxMax);
    expect(result[0].id).toBe("1:5");
    expect(result[result.length - 1].id).toBe(`1:${count - 1}`);
  });

  it("trims an existing inbox that is already over the limit", () => {
    const count = AI_LIMITS.inboxMax + 2;
    const existing = Array.from({ length: count }, (_, i) => makeSuggestion(`1:${i}`));
    const result = mergeInbox(existing, []);
    expect(result).toHaveLength(AI_LIMITS.inboxMax);
    expect(result[0].id).toBe("1:2");
  });
});

describe("suggestionToNewTask", () => {
  it("converts a create suggestion into a manual todo task", () => {
    const suggestion = makeSuggestion("42:0", {
      announcementId: 42,
      announcementTitle: "Quiz 2 announcement",
      moduleId: "mod-cs2040s",
      quote: "Quiz 2 will be held on 10 Feb.",
      type: "create",
      title: "Quiz 2",
      kind: "quiz",
      due: at("2027-02-10", "09:00"),
      allDay: false,
    });
    const s = suggestion as Extract<AnnouncementSuggestion, { type: "create" }>;
    expect(suggestionToNewTask(s, "sem-1")).toEqual({
      semesterId: "sem-1",
      moduleId: "mod-cs2040s",
      title: "Quiz 2",
      notes: 'From Canvas announcement "Quiz 2 announcement": "Quiz 2 will be held on 10 Feb."',
      kind: "quiz",
      status: "todo",
      priority: 2,
      due: at("2027-02-10", "09:00"),
      allDay: false,
      start: null,
      focusDate: null,
      subtasks: [],
      source: "manual",
      sourceRef: "ai:announcement:42:0",
      completedAt: null,
    });
  });

  it("handles a null moduleId", () => {
    const suggestion = makeSuggestion("7:1", { announcementId: 7, moduleId: null });
    const s = suggestion as Extract<AnnouncementSuggestion, { type: "create" }>;
    const task = suggestionToNewTask(s, "sem-2");
    expect(task.moduleId).toBeNull();
    expect(task.semesterId).toBe("sem-2");
    expect(task.sourceRef).toBe("ai:announcement:7:1");
  });
});
