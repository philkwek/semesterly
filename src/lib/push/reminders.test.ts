import { describe, expect, it } from "vitest";
import type { Module, Task } from "@/lib/types";
import {
  REMINDER_GRACE_MS,
  computeReminders,
  diffReminders,
  type ReminderDoc,
} from "@/lib/push/reminders";

// Tests run with TZ=Asia/Singapore (UTC+8, no DST).
const at = (iso: string) => new Date(iso);
const NOW = at("2027-01-15T12:00:00+08:00");

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "t1",
    semesterId: "sem1",
    moduleId: "m1",
    title: "Problem Set 1",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 2,
    due: "2027-01-15T14:00:00+08:00",
    allDay: false,
    subtasks: [],
    source: "manual",
    createdAt: "2027-01-01T00:00:00+08:00",
    updatedAt: "2027-01-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeModule(overrides: Partial<Module> = {}): Module {
  return {
    id: "m1",
    semesterId: "sem1",
    code: "CS2040S",
    name: "Data Structures and Algorithms",
    color: "blue",
    archived: false,
    createdAt: "2027-01-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeReminder(overrides: Partial<ReminderDoc> = {}): ReminderDoc {
  return {
    taskId: "t1",
    title: "CS2040S · Problem Set 1",
    body: "Due today at 14:00",
    url: "/tasks",
    tag: "t1@2027-01-15T14:00:00+08:00",
    fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
    due: "2027-01-15T14:00:00+08:00",
    sent: false,
    ...overrides,
  };
}

describe("computeReminders", () => {
  it("returns nothing when minutesBefore <= 0", () => {
    const tasks = [makeTask()];
    const modules = [makeModule()];
    expect(computeReminders(tasks, modules, 0, NOW)).toEqual([]);
    expect(computeReminders(tasks, modules, -30, NOW)).toEqual([]);
  });

  it("builds a reminder for an upcoming task with module code in title", () => {
    const result = computeReminders([makeTask()], [makeModule()], 30, NOW);
    expect(result).toEqual([
      {
        taskId: "t1",
        title: "CS2040S · Problem Set 1",
        body: "Due today at 14:00",
        url: "/tasks",
        tag: "t1@2027-01-15T14:00:00+08:00",
        fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
        due: "2027-01-15T14:00:00+08:00",
        sent: false,
      },
    ]);
  });

  it("falls back to the raw title when the module is missing or task has no module", () => {
    const noModuleId = makeTask({ id: "t2", moduleId: null });
    const unknownModule = makeTask({ id: "t3", moduleId: "missing" });
    const result = computeReminders([noModuleId, unknownModule], [makeModule()], 30, NOW);
    expect(result.map((r) => r.title)).toEqual(["Problem Set 1", "Problem Set 1"]);
    expect(result.map((r) => r.taskId)).toEqual(["t2", "t3"]);
  });

  it("excludes done tasks, events, tasks without a due date, and invalid due dates", () => {
    const tasks = [
      makeTask({ id: "done", status: "done" }),
      makeTask({ id: "event", kind: "event" }),
      makeTask({ id: "no-due", due: null }),
      makeTask({ id: "bad-due", due: "not-a-date" }),
      makeTask({ id: "ok", status: "doing" }),
    ];
    const result = computeReminders(tasks, [makeModule()], 30, NOW);
    expect(result.map((r) => r.taskId)).toEqual(["ok"]);
  });

  it("excludes tasks already past due", () => {
    const tasks = [
      makeTask({ id: "past", due: "2027-01-15T11:59:00+08:00" }),
      makeTask({ id: "exact", due: "2027-01-15T12:00:00+08:00" }),
      makeTask({ id: "future", due: "2027-01-15T12:01:00+08:00" }),
    ];
    const result = computeReminders(tasks, [makeModule()], 1, NOW);
    expect(result.map((r) => r.taskId)).toEqual(["future"]);
  });

  it("drops reminders whose fireAt is more than the grace window in the past", () => {
    // minutesBefore = 60 => fireAt = due - 60min.
    // now = 12:00, grace = 10min => cutoff = 11:50 => due cutoff = 12:50.
    const dueCutoff = NOW.getTime() - REMINDER_GRACE_MS + 60 * 60_000;
    const kept = makeTask({ id: "kept", due: new Date(dueCutoff).toISOString() }); // fireAt 11:50
    const dropped = makeTask({ id: "dropped", due: new Date(dueCutoff - 1).toISOString() }); // fireAt 11:49
    const result = computeReminders([kept, dropped], [makeModule()], 60, NOW);
    expect(result.map((r) => r.taskId)).toEqual(["kept"]);
  });

  it("keeps reminders whose fireAt is in the future or within the grace window", () => {
    // minutesBefore = 30 => fireAt = due - 30min.
    const futureFire = makeTask({ id: "future-fire", due: "2027-01-15T14:00:00+08:00" }); // fireAt 13:30
    const insideGrace = makeTask({ id: "inside-grace", due: "2027-01-15T12:25:00+08:00" }); // fireAt 11:55
    const result = computeReminders([futureFire, insideGrace], [makeModule()], 30, NOW);
    expect(result.map((r) => r.taskId)).toEqual(["future-fire", "inside-grace"]);
    expect(result.map((r) => r.fireAt)).toEqual([
      at("2027-01-15T13:30:00+08:00").getTime(),
      at("2027-01-15T11:55:00+08:00").getTime(),
    ]);
  });

  it("formats the body relative to the fire time, not sync time", () => {
    const tasks = [
      makeTask({ id: "today", due: "2027-01-15T23:59:00+08:00" }),
      makeTask({ id: "later", due: "2027-01-25T10:00:00+08:00" }),
    ];
    // 30 min lead: each push fires on the due day, so it reads "Today".
    const result = computeReminders(tasks, [makeModule()], 30, NOW);
    expect(result.map((r) => r.body)).toEqual(["Due today at 23:59", "Due today at 10:00"]);
    // 2-day lead: the fire time is two days before, so it reads as a weekday.
    const early = computeReminders(tasks.slice(1), [makeModule()], 2 * 24 * 60, NOW);
    expect(early[0].body).toBe("Due Mon at 10:00");
  });

  it("produces the same body regardless of when the sync runs", () => {
    const tasks = [makeTask({ id: "x", due: "2027-01-25T10:00:00+08:00" })];
    const a = computeReminders(tasks, [makeModule()], 60, NOW);
    const b = computeReminders(tasks, [makeModule()], 60, new Date(NOW.getTime() + 3 * 86_400_000));
    expect(b[0].body).toBe(a[0].body);
  });
});

describe("diffReminders", () => {
  it("upserts new reminders and removes nothing when existing is empty", () => {
    const desired = [makeReminder({ taskId: "t1" }), makeReminder({ taskId: "t2", tag: "t2@x" })];
    const diff = diffReminders(desired, []);
    expect(diff.remove).toEqual([]);
    expect(diff.upsert).toEqual(desired);
  });

  it("removes existing reminders no longer desired", () => {
    const desired = [makeReminder({ taskId: "t1" })];
    const existing = [
      makeReminder({ taskId: "t1" }),
      makeReminder({ taskId: "gone", tag: "gone@x" }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.remove).toEqual(["gone"]);
    expect(diff.upsert).toEqual([]);
  });

  it("treats identical reminders as a no-op, even when already sent", () => {
    const desired = [makeReminder({ taskId: "t1", sent: false })];
    const existing = [
      makeReminder({ taskId: "t1", sent: true, sentAt: 1_700_000_000_000 }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.upsert).toEqual([]);
    expect(diff.remove).toEqual([]);
  });

  it("upserts when only text changes, preserving sent/sentAt", () => {
    const desired = [
      makeReminder({ taskId: "t1", title: "CS2040S · Problem Set 1 (edited)", body: "Due today at 14:00" }),
    ];
    const existing = [
      makeReminder({ taskId: "t1", sent: true, sentAt: 1_700_000_000_000 }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.remove).toEqual([]);
    expect(diff.upsert).toHaveLength(1);
    expect(diff.upsert[0]).toMatchObject({
      taskId: "t1",
      title: "CS2040S · Problem Set 1 (edited)",
      sent: true,
      sentAt: 1_700_000_000_000,
    });
  });

  it("detects changes in body, url, tag and due as text changes without resetting sent", () => {
    const base = makeReminder({ taskId: "t1" });
    const sent = makeReminder({ taskId: "t1", sent: true, sentAt: 42 });
    for (const patch of [
      { body: "Due today at 15:00" },
      { url: "/tasks/t1" },
      { tag: "new-tag" },
      { due: "2027-01-15T14:00:00+08:00 " },
    ] as Partial<ReminderDoc>[]) {
      const diff = diffReminders([{ ...base, ...patch }], [sent]);
      expect(diff.upsert).toHaveLength(1);
      expect(diff.upsert[0].sent).toBe(true);
      expect(diff.upsert[0].sentAt).toBe(42);
    }
  });

  it("resets sent/sentAt when fireAt changes", () => {
    const desired = [
      makeReminder({ taskId: "t1", fireAt: at("2027-01-15T13:00:00+08:00").getTime() }),
    ];
    const existing = [
      makeReminder({ taskId: "t1", sent: true, sentAt: 1_700_000_000_000 }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.remove).toEqual([]);
    expect(diff.upsert).toEqual([
      {
        ...desired[0],
        sent: false,
        sentAt: null,
      },
    ]);
  });

  it("combines upserts and removes in one diff", () => {
    const desired = [
      makeReminder({ taskId: "same" }),
      makeReminder({ taskId: "changed", title: "New title" }),
      makeReminder({ taskId: "new" }),
    ];
    const existing = [
      makeReminder({ taskId: "same" }),
      makeReminder({ taskId: "changed", sent: true, sentAt: 7 }),
      makeReminder({ taskId: "removed" }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.remove).toEqual(["removed"]);
    expect(diff.upsert.map((r) => r.taskId)).toEqual(["changed", "new"]);
    expect(diff.upsert[0].sent).toBe(true);
    expect(diff.upsert[0].sentAt).toBe(7);
    expect(diff.upsert[1].sent).toBe(false);
  });
});
