import { describe, expect, it } from "vitest";
import type { Module, ReminderByKind, Task, TaskReminder } from "@/lib/types";
import { defaultReminderByKind } from "@/lib/reminderSettings";
import {
  REMINDER_GRACE_MS,
  computeReminders,
  computeRetryableReminders,
  diffReminders,
  resolveTaskReminderItems,
  taskUrl,
  type ReminderDoc,
} from "@/lib/push/reminders";

// Tests run with TZ=Asia/Singapore (UTC+8, no DST).
const at = (iso: string) => new Date(iso);
const NOW = at("2027-01-15T12:00:00+08:00");

function makeReminders(overrides: Partial<ReminderByKind> = {}): ReminderByKind {
  return { ...defaultReminderByKind(), ...overrides };
}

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
  const taskId = overrides.taskId ?? "t1";
  return {
    id: `${taskId}:b30`,
    taskId,
    title: "CS2040S · Problem Set 1",
    body: "Due today at 14:00",
    url: "/tasks",
    tag: `${taskId}:b30@2027-01-15T14:00:00+08:00`,
    fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
    due: "2027-01-15T14:00:00+08:00",
    sent: false,
    ...overrides,
  };
}

describe("taskUrl", () => {
  it("escapes ids so they survive the query string", () => {
    const id = "rule:r1&w=3#a";
    const url = new URL(taskUrl(id), "https://example.com");
    expect(url.pathname).toBe("/tasks");
    expect(url.searchParams.get("task")).toBe(id);
  });
});

describe("resolveTaskReminderItems", () => {
  it("follows the task kind's settings by default and when mode is default", () => {
    const reminders = makeReminders({
      assignment: { enabled: true, offsets: [60, 15] },
      lecture: { enabled: false, offsets: [30] },
    });
    const task = makeTask();
    expect(resolveTaskReminderItems(task, reminders)).toEqual([
      { type: "before", minutes: 60 },
      { type: "before", minutes: 15 },
    ]);
    expect(
      resolveTaskReminderItems({ ...task, reminder: { mode: "default", items: [] } }, reminders),
    ).toEqual([
      { type: "before", minutes: 60 },
      { type: "before", minutes: 15 },
    ]);
    expect(resolveTaskReminderItems(makeTask({ kind: "lecture" }), reminders)).toEqual([]);
  });

  it("uses custom items even when the task kind is disabled", () => {
    const reminders = makeReminders({ lecture: { enabled: false, offsets: [30] } });
    const reminder: TaskReminder = {
      mode: "custom",
      items: [{ type: "before", minutes: 10 }],
    };
    expect(
      resolveTaskReminderItems(makeTask({ kind: "lecture", reminder }), reminders),
    ).toEqual([{ type: "before", minutes: 10 }]);
  });

  it("returns nothing for an off override even when the kind is enabled", () => {
    const reminders = makeReminders({ assignment: { enabled: true, offsets: [30] } });
    const task = makeTask({ reminder: { mode: "off", items: [] } });
    expect(resolveTaskReminderItems(task, reminders)).toEqual([]);
  });
});

describe("computeReminders", () => {
  it("returns nothing when every kind is disabled", () => {
    const off = Object.fromEntries(
      Object.entries(defaultReminderByKind()).map(([kind, setting]) => [
        kind,
        { ...setting, enabled: false },
      ]),
    ) as ReminderByKind;
    expect(computeReminders([makeTask()], [makeModule()], off, NOW)).toEqual([]);
  });

  it("builds the default 1-day reminder for an assignment", () => {
    const task = makeTask({ due: "2027-01-25T10:00:00+08:00" });
    const result = computeReminders([task], [makeModule()], makeReminders(), NOW);
    expect(result).toEqual([
      {
        id: "t1:b1440",
        taskId: "t1",
        title: "CS2040S · Problem Set 1",
        body: "Due tomorrow at 10:00",
        url: "/tasks?task=t1",
        tag: "t1:b1440@2027-01-25T10:00:00+08:00",
        fireAt: at("2027-01-24T10:00:00+08:00").getTime(),
        due: "2027-01-25T10:00:00+08:00",
        sent: false,
      },
    ]);
  });

  it("applies defaults per kind: assignment/quiz/exam fire, lecture/todo do not", () => {
    const tasks = [
      makeTask({ id: "a", kind: "assignment", due: "2027-01-25T10:00:00+08:00" }),
      makeTask({ id: "q", kind: "quiz", due: "2027-01-25T10:00:00+08:00" }),
      makeTask({ id: "e", kind: "exam", due: "2027-01-25T10:00:00+08:00" }),
      makeTask({ id: "l", kind: "lecture", due: "2027-01-25T10:00:00+08:00" }),
      makeTask({ id: "td", kind: "todo", due: "2027-01-25T10:00:00+08:00" }),
    ];
    const result = computeReminders(tasks, [makeModule()], makeReminders(), NOW);
    expect(result.map((r) => r.taskId)).toEqual(["a", "q", "e"]);
    expect(result.map((r) => r.id)).toEqual(["a:b1440", "q:b1440", "e:b1440"]);
  });

  it("supports multiple offsets in the configured order", () => {
    const reminders = makeReminders({
      assignment: { enabled: true, offsets: [1440, 60, 30] },
    });
    const task = makeTask({ due: "2027-01-25T10:00:00+08:00" });
    const result = computeReminders([task], [makeModule()], reminders, NOW);
    expect(result.map((r) => r.id)).toEqual(["t1:b1440", "t1:b60", "t1:b30"]);
    expect(result.map((r) => r.fireAt)).toEqual([
      at("2027-01-24T10:00:00+08:00").getTime(),
      at("2027-01-25T09:00:00+08:00").getTime(),
      at("2027-01-25T09:30:00+08:00").getTime(),
    ]);
    expect(result.map((r) => r.tag)).toEqual([
      "t1:b1440@2027-01-25T10:00:00+08:00",
      "t1:b60@2027-01-25T10:00:00+08:00",
      "t1:b30@2027-01-25T10:00:00+08:00",
    ]);
  });

  it("falls back to the raw title when the module is missing or task has no module", () => {
    const noModuleId = makeTask({ id: "t2", moduleId: null, due: "2027-01-25T10:00:00+08:00" });
    const unknownModule = makeTask({ id: "t3", moduleId: "missing", due: "2027-01-25T10:00:00+08:00" });
    const result = computeReminders(
      [noModuleId, unknownModule],
      [makeModule()],
      makeReminders(),
      NOW,
    );
    expect(result.map((r) => r.title)).toEqual(["Problem Set 1", "Problem Set 1"]);
    expect(result.map((r) => r.taskId)).toEqual(["t2", "t3"]);
    expect(result.map((r) => r.id)).toEqual(["t2:b1440", "t3:b1440"]);
  });

  it("fires a custom override on a disabled kind, including at reminders", () => {
    const reminders = makeReminders({ lecture: { enabled: false, offsets: [1440] } });
    const task = makeTask({
      kind: "lecture",
      notes: "First line of notes\nSecond line",
      reminder: {
        mode: "custom",
        items: [
          { type: "before", minutes: 30 },
          { type: "at", at: "2027-01-15T15:00:00+08:00" },
        ],
      },
    });
    const result = computeReminders([task], [makeModule()], reminders, NOW);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      id: "t1:b30",
      taskId: "t1",
      fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
      body: "Due today at 14:00",
      tag: "t1:b30@2027-01-15T14:00:00+08:00",
    });
    const atFire = at("2027-01-15T15:00:00+08:00").getTime();
    expect(result[1]).toMatchObject({
      id: `t1:a${atFire}`,
      taskId: "t1",
      fireAt: atFire,
      body: "First line of notes",
      tag: `t1:a${atFire}@2027-01-15T14:00:00+08:00`,
    });
  });

  it("suppresses everything for an off override on an enabled kind", () => {
    const reminders = makeReminders({ assignment: { enabled: true, offsets: [30] } });
    const task = makeTask({ reminder: { mode: "off", items: [] } });
    expect(computeReminders([task], [makeModule()], reminders, NOW)).toEqual([]);
  });

  it("uses the due notification for at reminders while due is in the future, else notes", () => {
    const fireIso = "2027-01-15T13:00:00+08:00";
    const withFutureDue = makeTask({
      id: "future-due",
      due: "2027-01-15T14:00:00+08:00",
      reminder: { mode: "custom", items: [{ type: "at", at: fireIso }] },
    });
    const withNotes = makeTask({
      id: "notes",
      due: null,
      notes: "   \n  Submit slides  \nmore text",
      reminder: { mode: "custom", items: [{ type: "at", at: fireIso }] },
    });
    const withEmptyNotes = makeTask({
      id: "empty",
      due: null,
      notes: "",
      reminder: { mode: "custom", items: [{ type: "at", at: fireIso }] },
    });
    const withPastDue = makeTask({
      id: "past-due",
      due: "2027-01-15T12:30:00+08:00",
      notes: "Bring cheat sheet",
      reminder: { mode: "custom", items: [{ type: "at", at: fireIso }] },
    });
    const result = computeReminders(
      [withFutureDue, withNotes, withEmptyNotes, withPastDue],
      [makeModule()],
      makeReminders(),
      NOW,
    );
    expect(result.map((r) => r.body)).toEqual([
      "Due today at 14:00",
      "Submit slides",
      "Reminder",
      "Bring cheat sheet",
    ]);
    const fireMs = at(fireIso).getTime();
    expect(result.map((r) => r.id)).toEqual([
      `future-due:a${fireMs}`,
      `notes:a${fireMs}`,
      `empty:a${fireMs}`,
      `past-due:a${fireMs}`,
    ]);
  });

  it("truncates long note lines for at reminders without a future due", () => {
    const notes = "x".repeat(200);
    const task = makeTask({
      due: null,
      notes,
      reminder: { mode: "custom", items: [{ type: "at", at: "2027-01-15T13:00:00+08:00" }] },
    });
    const result = computeReminders([task], [makeModule()], makeReminders(), NOW);
    expect(result[0].body.length).toBeLessThanOrEqual(120);
    expect(result[0].body).toBe("x".repeat(120));
  });

  it("no longer skips events and anchors them to start (falling back to due)", () => {
    const reminders = makeReminders({ event: { enabled: true, offsets: [60] } });
    const withStart = makeTask({
      id: "ev1",
      kind: "event",
      start: "2027-01-15T18:00:00+08:00",
      due: "2027-01-15T20:00:00+08:00",
    });
    const withoutStart = makeTask({
      id: "ev2",
      kind: "event",
      start: null,
      due: "2027-01-15T19:00:00+08:00",
    });
    const result = computeReminders([withStart, withoutStart], [makeModule()], reminders, NOW);
    expect(result.map((r) => r.id)).toEqual(["ev1:b60", "ev2:b60"]);
    expect(result.map((r) => r.fireAt)).toEqual([
      at("2027-01-15T17:00:00+08:00").getTime(),
      at("2027-01-15T18:00:00+08:00").getTime(),
    ]);
    expect(result.map((r) => r.body)).toEqual(["Due today at 18:00", "Due today at 19:00"]);
    expect(result.map((r) => r.tag)).toEqual([
      "ev1:b60@2027-01-15T18:00:00+08:00",
      "ev2:b60@2027-01-15T19:00:00+08:00",
    ]);
  });

  it("skips done tasks, tasks without anchors, invalid dates and invalid items", () => {
    const reminders = makeReminders({
      assignment: { enabled: true, offsets: [30] },
      lecture: { enabled: true, offsets: [30] },
    });
    const tasks = [
      makeTask({ id: "done", status: "done" }),
      makeTask({ id: "no-due", due: null }),
      makeTask({ id: "bad-due", due: "not-a-date" }),
      makeTask({ id: "ok", status: "doing" }),
      makeTask({
        id: "bad-at",
        due: null,
        reminder: { mode: "custom", items: [{ type: "at", at: "nope" }] },
      }),
    ];
    const result = computeReminders(tasks, [makeModule()], reminders, NOW);
    expect(result.map((r) => r.taskId)).toEqual(["ok"]);
  });

  it("excludes tasks whose anchor is already at or before now", () => {
    const tasks = [
      makeTask({ id: "past", due: "2027-01-15T11:59:00+08:00" }),
      makeTask({ id: "exact", due: "2027-01-15T12:00:00+08:00" }),
      makeTask({ id: "future", due: "2027-01-15T12:01:00+08:00" }),
    ];
    const reminders = makeReminders({ assignment: { enabled: true, offsets: [1] } });
    const result = computeReminders(tasks, [makeModule()], reminders, NOW);
    expect(result.map((r) => r.taskId)).toEqual(["future"]);
  });

  it("drops reminders whose fireAt is more than the grace window in the past", () => {
    // offset = 60 => fireAt = due - 60min.
    // now = 12:00, grace = 10min => cutoff = 11:50 => due cutoff = 12:50.
    const dueCutoff = NOW.getTime() - REMINDER_GRACE_MS + 60 * 60_000;
    const kept = makeTask({ id: "kept", due: new Date(dueCutoff).toISOString() }); // fireAt 11:50
    const dropped = makeTask({ id: "dropped", due: new Date(dueCutoff - 1).toISOString() }); // fireAt 11:49
    const reminders = makeReminders({ assignment: { enabled: true, offsets: [60] } });
    const result = computeReminders([kept, dropped], [makeModule()], reminders, NOW);
    expect(result.map((r) => r.taskId)).toEqual(["kept"]);
  });

  it("keeps reminders whose fireAt is in the future or within the grace window", () => {
    const reminders = makeReminders({ assignment: { enabled: true, offsets: [30] } });
    const futureFire = makeTask({ id: "future-fire", due: "2027-01-15T14:00:00+08:00" }); // fireAt 13:30
    const insideGrace = makeTask({ id: "inside-grace", due: "2027-01-15T12:25:00+08:00" }); // fireAt 11:55
    const result = computeReminders([futureFire, insideGrace], [makeModule()], reminders, NOW);
    expect(result.map((r) => r.taskId)).toEqual(["future-fire", "inside-grace"]);
    expect(result.map((r) => r.fireAt)).toEqual([
      at("2027-01-15T13:30:00+08:00").getTime(),
      at("2027-01-15T11:55:00+08:00").getTime(),
    ]);
  });

  it("drops at reminders older than the grace window but keeps recent ones", () => {
    const inGrace = new Date(NOW.getTime() - REMINDER_GRACE_MS).toISOString();
    const tooOld = new Date(NOW.getTime() - REMINDER_GRACE_MS - 1).toISOString();
    const task = makeTask({
      due: null,
      reminder: {
        mode: "custom",
        items: [
          { type: "at", at: inGrace },
          { type: "at", at: tooOld },
        ],
      },
    });
    const result = computeReminders([task], [makeModule()], makeReminders(), NOW);
    expect(result.map((r) => r.fireAt)).toEqual([Date.parse(inGrace)]);
  });

  it("formats the body relative to the fire time, not sync time", () => {
    const tasks = [
      makeTask({ id: "today", due: "2027-01-15T23:59:00+08:00" }),
      makeTask({ id: "later", due: "2027-01-25T10:00:00+08:00" }),
    ];
    // 30 min lead: each push fires on the due day, so it reads "Today".
    const lead30 = makeReminders({ assignment: { enabled: true, offsets: [30] } });
    const result = computeReminders(tasks, [makeModule()], lead30, NOW);
    expect(result.map((r) => r.body)).toEqual(["Due today at 23:59", "Due today at 10:00"]);
    // 2-day lead: the fire time is two days before, so it reads as a weekday.
    const lead2d = makeReminders({ assignment: { enabled: true, offsets: [2 * 24 * 60] } });
    const early = computeReminders(tasks.slice(1), [makeModule()], lead2d, NOW);
    expect(early[0].body).toBe("Due Mon at 10:00");
  });

  it("produces the same body regardless of when the sync runs", () => {
    const reminders = makeReminders({ assignment: { enabled: true, offsets: [60] } });
    const tasks = [makeTask({ id: "x", due: "2027-01-25T10:00:00+08:00" })];
    const a = computeReminders(tasks, [makeModule()], reminders, NOW);
    const b = computeReminders(
      tasks,
      [makeModule()],
      reminders,
      new Date(NOW.getTime() + 3 * 86_400_000),
    );
    expect(b[0].body).toBe(a[0].body);
  });

  it("dedupes items that produce the same reminder id", () => {
    const task = makeTask({
      reminder: {
        mode: "custom",
        items: [
          { type: "before", minutes: 30 },
          { type: "before", minutes: 30 },
        ],
      },
    });
    const result = computeReminders([task], [makeModule()], makeReminders(), NOW);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("t1:b30");
  });
});

describe("diffReminders", () => {
  it("upserts new reminders and removes nothing when existing is empty", () => {
    const desired = [
      makeReminder({ id: "t1:b30", taskId: "t1" }),
      makeReminder({ id: "t2:b30", taskId: "t2", tag: "t2:b30@x" }),
    ];
    const diff = diffReminders(desired, []);
    expect(diff.remove).toEqual([]);
    expect(diff.upsert).toEqual(desired);
  });

  it("removes existing reminders by id when no longer desired", () => {
    const desired = [makeReminder({ id: "t1:b30", taskId: "t1" })];
    const existing = [
      makeReminder({ id: "t1:b30", taskId: "t1" }),
      makeReminder({ id: "gone:b30", taskId: "gone" }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.remove).toEqual(["gone:b30"]);
    expect(diff.upsert).toEqual([]);
  });

  it("keys by reminder id, allowing several reminders per task", () => {
    const desired = [
      makeReminder({ id: "t1:b30", taskId: "t1" }),
      makeReminder({ id: "t1:b60", taskId: "t1", fireAt: at("2027-01-15T13:00:00+08:00").getTime() }),
    ];
    const existing = [makeReminder({ id: "t1:b30", taskId: "t1" })];
    const diff = diffReminders(desired, existing);
    expect(diff.remove).toEqual([]);
    expect(diff.upsert.map((r) => r.id)).toEqual(["t1:b60"]);
  });

  it("treats identical reminders as a no-op, even when already sent", () => {
    const desired = [makeReminder({ id: "t1:b30", sent: false })];
    const existing = [
      makeReminder({ id: "t1:b30", sent: true, sentAt: 1_700_000_000_000 }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.upsert).toEqual([]);
    expect(diff.remove).toEqual([]);
  });

  it("upserts when only text changes, preserving sent/sentAt", () => {
    const desired = [
      makeReminder({
        id: "t1:b30",
        title: "CS2040S · Problem Set 1 (edited)",
        body: "Due today at 14:00",
      }),
    ];
    const existing = [
      makeReminder({ id: "t1:b30", sent: true, sentAt: 1_700_000_000_000 }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.remove).toEqual([]);
    expect(diff.upsert).toHaveLength(1);
    expect(diff.upsert[0]).toMatchObject({
      id: "t1:b30",
      taskId: "t1",
      title: "CS2040S · Problem Set 1 (edited)",
      sent: true,
      sentAt: 1_700_000_000_000,
    });
  });

  it("detects changes in body, url, tag and due as text changes without resetting sent", () => {
    const base = makeReminder({ id: "t1:b30" });
    const sent = makeReminder({ id: "t1:b30", sent: true, sentAt: 42 });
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

  it("resets sent/sentAt when fireAt changes for the same id", () => {
    const desired = [
      makeReminder({
        id: "t1:b30",
        fireAt: at("2027-01-15T13:00:00+08:00").getTime(),
      }),
    ];
    const existing = [
      makeReminder({ id: "t1:b30", sent: true, sentAt: 1_700_000_000_000 }),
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
      makeReminder({ id: "same:b30", taskId: "same" }),
      makeReminder({ id: "changed:b30", taskId: "changed", title: "New title" }),
      makeReminder({ id: "new:b30", taskId: "new" }),
    ];
    const existing = [
      makeReminder({ id: "same:b30", taskId: "same" }),
      makeReminder({ id: "changed:b30", taskId: "changed", sent: true, sentAt: 7 }),
      makeReminder({ id: "removed:b30", taskId: "removed" }),
    ];
    const diff = diffReminders(desired, existing);
    expect(diff.remove).toEqual(["removed:b30"]);
    expect(diff.upsert.map((r) => r.id)).toEqual(["changed:b30", "new:b30"]);
    expect(diff.upsert[0].sent).toBe(true);
    expect(diff.upsert[0].sentAt).toBe(7);
    expect(diff.upsert[1].sent).toBe(false);
  });

  describe("legacy reminders without an id field", () => {
    function legacyReminder(
      overrides: Partial<ReminderDoc> = {},
      options: { includeId?: boolean } = {},
    ): ReminderDoc {
      const base: ReminderDoc = {
        id: "t1",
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
      if (options.includeId === false) {
        const { id: _drop, ...withoutId } = base;
        return withoutId as unknown as ReminderDoc;
      }
      return base;
    }

    it("treats a missing id as the taskId when matching/removing", () => {
      const desired = [
        makeReminder({
          id: "t1:b30",
          taskId: "t1",
          fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
        }),
      ];
      const legacy = legacyReminder({ sent: false }, { includeId: false });
      const diff = diffReminders(desired, [legacy]);
      expect(diff.remove).toEqual(["t1"]);
      expect(diff.upsert).toHaveLength(1);
      expect(diff.upsert[0].id).toBe("t1:b30");
      expect(diff.upsert[0].sent).toBe(false);
    });

    it("carries sent/sentAt over when replacing a sent legacy doc with same task and fireAt", () => {
      const desired = [
        makeReminder({
          id: "t1:b30",
          taskId: "t1",
          fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
        }),
      ];
      const legacy = legacyReminder(
        { sent: true, sentAt: 1_700_000_000_000 },
        { includeId: false },
      );
      const diff = diffReminders(desired, [legacy]);
      expect(diff.remove).toEqual(["t1"]);
      expect(diff.upsert).toEqual([
        {
          ...desired[0],
          sent: true,
          sentAt: 1_700_000_000_000,
        },
      ]);
    });

    it("does not carry sent when the legacy fireAt differs", () => {
      const desired = [
        makeReminder({
          id: "t1:b30",
          taskId: "t1",
          fireAt: at("2027-01-15T13:00:00+08:00").getTime(),
        }),
      ];
      const legacy = legacyReminder({ sent: true, sentAt: 42 }, { includeId: false });
      const diff = diffReminders(desired, [legacy]);
      expect(diff.remove).toEqual(["t1"]);
      expect(diff.upsert[0].sent).toBe(false);
      expect(diff.upsert[0].sentAt).toBeUndefined();
    });

    it("does not carry sent from a legacy doc for another task", () => {
      const desired = [
        makeReminder({
          id: "t2:b30",
          taskId: "t2",
          fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
        }),
      ];
      const legacy = legacyReminder({ sent: true, sentAt: 42 }, { includeId: false });
      const diff = diffReminders(desired, [legacy]);
      expect(diff.remove).toEqual(["t1"]);
      expect(diff.upsert[0].sent).toBe(false);
    });

    it("does not carry sent from a non-legacy (colon id) removed doc", () => {
      const desired = [
        makeReminder({
          id: "t1:b60",
          taskId: "t1",
          fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
        }),
      ];
      const existing = [
        makeReminder({
          id: "t1:b30",
          taskId: "t1",
          fireAt: at("2027-01-15T13:30:00+08:00").getTime(),
          sent: true,
          sentAt: 42,
        }),
      ];
      const diff = diffReminders(desired, existing);
      expect(diff.remove).toEqual(["t1:b30"]);
      expect(diff.upsert[0].sent).toBe(false);
    });
  });
});

describe("overdue unsent reminders", () => {
  const reminders = makeReminders({ assignment: { enabled: true, offsets: [30, 0] } });
  const task = makeTask(); // due 14:00
  const stored = computeReminders([task], [], reminders, NOW);
  const later = at("2027-01-15T15:00:00+08:00");

  function diffAt(now: Date, tasks: Task[], existing: ReminderDoc[]) {
    return diffReminders(
      computeReminders(tasks, [], reminders, now),
      existing,
      computeRetryableReminders(tasks, [], reminders, now),
    );
  }

  it("keeps them for 6 hours without rewriting, then removes them", () => {
    expect(diffAt(later, [task], stored)).toEqual({ upsert: [], remove: [] });
    expect(diffAt(at("2027-01-15T20:01:00+08:00"), [task], stored).remove).toHaveLength(2);
    expect(diffAt(later, [task], []).upsert).toEqual([]);
  });

  it("still removes them when sent, or the task is done, deleted or moved", () => {
    const sent = stored.map((r) => ({ ...r, sent: true }));
    expect(diffAt(later, [task], sent).remove).toHaveLength(2);
    expect(diffAt(later, [{ ...task, status: "done" }], stored).remove).toHaveLength(2);
    expect(diffAt(later, [], stored).remove).toHaveLength(2);
    const moved = { ...task, due: "2027-01-15T13:00:00+08:00" };
    expect(diffAt(later, [moved], stored).remove).toHaveLength(2);
  });
});
