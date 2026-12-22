import { describe, expect, it } from "vitest";
import {
  defaultReminderByKind,
  migrateReminderSettings,
  normalizeTaskReminder,
} from "@/lib/reminderSettings";
import { cloneSettings, mergeSettings, normalizeTask } from "@/data/backend";
import { TASK_KINDS, type ReminderByKind, type Task } from "@/lib/types";

const NON_EVENT_KINDS = TASK_KINDS.filter((kind) => kind !== "event");

describe("defaultReminderByKind", () => {
  it("enables a 1-day reminder for assignments, quizzes and exams only", () => {
    const defaults = defaultReminderByKind();
    expect(Object.keys(defaults).sort()).toEqual([...TASK_KINDS].sort());
    for (const kind of TASK_KINDS) {
      const expectedEnabled = kind === "assignment" || kind === "quiz" || kind === "exam";
      expect(defaults[kind]).toEqual({ enabled: expectedEnabled, offsets: [1440] });
    }
  });

  it("returns fresh objects on each call", () => {
    const a = defaultReminderByKind();
    a.assignment.offsets.push(30);
    a.assignment.enabled = false;
    expect(defaultReminderByKind().assignment).toEqual({ enabled: true, offsets: [1440] });
  });
});

describe("migrateReminderSettings", () => {
  it("migrates legacy notifyMinutesBefore = 60 to all 8 non-event kinds enabled with [60]", () => {
    const result = migrateReminderSettings({ notifyMinutesBefore: 60 });
    expect(Object.keys(result).sort()).toEqual([...TASK_KINDS].sort());
    for (const kind of TASK_KINDS) {
      if (kind === "event") {
        expect(result[kind]).toEqual({ enabled: false, offsets: [60] });
      } else {
        expect(result[kind]).toEqual({ enabled: true, offsets: [60] });
      }
    }
  });

  it("migrates legacy notifyMinutesBefore > 0 for all non-event kinds", () => {
    const result = migrateReminderSettings({ notifyMinutesBefore: 15 });
    for (const kind of NON_EVENT_KINDS) {
      expect(result[kind]).toEqual({ enabled: true, offsets: [15] });
    }
    expect(result.event).toEqual({ enabled: false, offsets: [15] });
  });

  it("falls back to defaults for legacy notifyMinutesBefore = 0 or invalid values", () => {
    for (const source of [
      { notifyMinutesBefore: 0 },
      { notifyMinutesBefore: -30 },
      { notifyMinutesBefore: Number.NaN },
      { notifyMinutesBefore: "60" },
      {},
      undefined,
      null,
      "nope",
    ]) {
      expect(migrateReminderSettings(source)).toEqual(defaultReminderByKind());
    }
  });

  it("preserves and normalises an existing reminders object", () => {
    const source = {
      reminders: {
        assignment: {
          enabled: true,
          offsets: [120, 30, 120, 0, -5, 1.5, 60, 90, 200, Number.NaN],
        },
        quiz: { enabled: false, offsets: "bad" },
        lecture: { enabled: true, offsets: [] },
        reading: { enabled: "yes", offsets: [45, "10", 45] },
        unknownKind: { enabled: true, offsets: [5] },
      },
    };
    const result = migrateReminderSettings(source);
    // finite integers > 0, deduped, sorted descending, capped at 3
    expect(result.assignment).toEqual({ enabled: true, offsets: [200, 120, 90] });
    // invalid offsets fall back to the default entry's offsets; enabled preserved when boolean
    expect(result.quiz).toEqual({ enabled: false, offsets: [1440] });
    expect(result.lecture).toEqual({ enabled: true, offsets: [] });
    // non-boolean enabled falls back to the kind's default (reading is disabled)
    expect(result.reading).toEqual({ enabled: false, offsets: [45] });
    // missing kinds fall back to defaults
    expect(result.exam).toEqual({ enabled: true, offsets: [1440] });
    expect(result.todo).toEqual({ enabled: false, offsets: [1440] });
    expect(result.event).toEqual({ enabled: false, offsets: [1440] });
    expect("unknownKind" in result).toBe(false);
  });

  it("keeps an explicitly emptied offsets list", () => {
    const out = migrateReminderSettings({ reminders: { quiz: { enabled: true, offsets: [] } } });
    expect(out.quiz).toEqual({ enabled: true, offsets: [] });
  });

  it("treats an empty reminders object as all defaults", () => {
    expect(migrateReminderSettings({ reminders: {} })).toEqual(defaultReminderByKind());
  });

  it("ignores legacy notifyMinutesBefore when a reminders object exists", () => {
    const result = migrateReminderSettings({
      notifyMinutesBefore: 60,
      reminders: {
        assignment: { enabled: false, offsets: [30] },
      },
    });
    expect(result.assignment).toEqual({ enabled: false, offsets: [30] });
    expect(result.quiz).toEqual({ enabled: true, offsets: [1440] });
    expect(result.todo).toEqual({ enabled: false, offsets: [1440] });
  });

  it("treats an invalid reminders value as missing and falls back to legacy/default", () => {
    expect(migrateReminderSettings({ reminders: "bad", notifyMinutesBefore: 30 }).assignment).toEqual({
      enabled: true,
      offsets: [30],
    });
    expect(migrateReminderSettings({ reminders: [], notifyMinutesBefore: 30 }).assignment).toEqual({
      enabled: true,
      offsets: [30],
    });
    expect(migrateReminderSettings({ reminders: 42 })).toEqual(defaultReminderByKind());
  });

  it("keeps each kind normalised with at most 3 unique positive integer offsets", () => {
    const raw = {
      reminders: {
        assignment: { enabled: true, offsets: [1440, 60, 30, 15, 5] },
      },
    };
    const result: ReminderByKind = migrateReminderSettings(raw);
    expect(result.assignment.offsets).toEqual([1440, 60, 30]);
  });
});

describe("mergeSettings wiring", () => {
  it("populates reminders from defaults for empty settings", () => {
    const settings = mergeSettings(undefined);
    expect(settings.reminders).toEqual(defaultReminderByKind());
    expect(settings.notifyMinutesBefore).toBe(60);
  });

  it("migrates legacy stored settings", () => {
    const settings = mergeSettings({ notifyMinutesBefore: 60, theme: "dark" });
    expect("theme" in settings).toBe(false);
    expect(settings.reminders.assignment).toEqual({ enabled: true, offsets: [60] });
    expect(settings.reminders.event).toEqual({ enabled: false, offsets: [60] });
    expect(settings.notifyMinutesBefore).toBe(60);
  });

  it("preserves stored reminders over legacy notifyMinutesBefore", () => {
    const settings = mergeSettings({
      notifyMinutesBefore: 60,
      reminders: {
        ...defaultReminderByKind(),
        assignment: { enabled: true, offsets: [120, 30] },
        event: { enabled: true, offsets: [15] },
      },
    });
    expect(settings.reminders.assignment).toEqual({ enabled: true, offsets: [120, 30] });
    expect(settings.reminders.event).toEqual({ enabled: true, offsets: [15] });
    expect(settings.reminders.lecture).toEqual({ enabled: false, offsets: [1440] });
  });

  it("cloneSettings deep-copies reminder offsets", () => {
    const original = mergeSettings(undefined);
    const cloned = cloneSettings(original);
    cloned.reminders.assignment.offsets.push(15);
    cloned.reminders.assignment.enabled = false;
    expect(cloned.reminders.assignment).toEqual({ enabled: false, offsets: [1440, 15] });
    expect(original.reminders.assignment).toEqual({ enabled: true, offsets: [1440] });
  });
});

describe("normalizeTaskReminder", () => {
  it("accepts valid default/off/custom reminders", () => {
    expect(normalizeTaskReminder({ mode: "default", items: [] })).toEqual({
      mode: "default",
      items: [],
    });
    expect(normalizeTaskReminder({ mode: "off", items: [] })).toEqual({
      mode: "off",
      items: [],
    });
    expect(
      normalizeTaskReminder({
        mode: "custom",
        items: [
          { type: "before", minutes: 30 },
          { type: "at", at: "2027-01-15T14:00:00+08:00" },
        ],
      }),
    ).toEqual({
      mode: "custom",
      items: [
        { type: "before", minutes: 30 },
        { type: "at", at: "2027-01-15T14:00:00+08:00" },
      ],
    });
  });

  it("rejects unknown modes and non-objects", () => {
    expect(normalizeTaskReminder({ mode: "sometimes", items: [] })).toBeNull();
    expect(normalizeTaskReminder(null)).toBeNull();
    expect(normalizeTaskReminder("custom")).toBeNull();
    expect(normalizeTaskReminder({ items: [] })).toBeNull();
  });

  it("drops invalid items and keeps at most 3 valid ones", () => {
    expect(
      normalizeTaskReminder({
        mode: "custom",
        items: [
          { type: "before", minutes: 0 },
          { type: "before", minutes: -5 },
          { type: "before", minutes: "30" },
          { type: "at", at: "not-a-date" },
          { type: "at", at: "" },
          { type: "unknown" },
          null,
          { type: "before", minutes: 10 },
          { type: "before", minutes: 20 },
          { type: "at", at: "2027-01-15T14:00:00+08:00" },
          { type: "before", minutes: 30 },
        ],
      }),
    ).toEqual({
      mode: "custom",
      items: [
        { type: "before", minutes: 10 },
        { type: "before", minutes: 20 },
        { type: "at", at: "2027-01-15T14:00:00+08:00" },
      ],
    });
  });
});

describe("normalizeTask", () => {
  function taskWithReminder(reminder: unknown): Task {
    return {
      id: "t1",
      semesterId: "sem1",
      moduleId: null,
      title: "Task",
      notes: "",
      kind: "assignment",
      status: "todo",
      priority: 2,
      due: null,
      allDay: false,
      subtasks: [],
      source: "manual",
      createdAt: "2027-01-01T00:00:00+08:00",
      updatedAt: "2027-01-01T00:00:00+08:00",
      reminder: reminder as Task["reminder"],
    };
  }

  it("keeps and normalises a valid reminder override", () => {
    const task = normalizeTask(
      taskWithReminder({
        mode: "custom",
        items: [
          { type: "before", minutes: 30 },
          { type: "at", at: "bad" },
          { type: "before", minutes: 15 },
        ],
      }),
    );
    expect(task.reminder).toEqual({
      mode: "custom",
      items: [
        { type: "before", minutes: 30 },
        { type: "before", minutes: 15 },
      ],
    });
  });

  it("drops an invalid reminder field so the task falls back to kind defaults", () => {
    const invalidMode = normalizeTask(taskWithReminder({ mode: "wat", items: [] }));
    expect("reminder" in invalidMode).toBe(false);
    const invalidType = normalizeTask(taskWithReminder("bad"));
    expect("reminder" in invalidType).toBe(false);
    const nullReminder = normalizeTask(taskWithReminder(null));
    expect("reminder" in nullReminder).toBe(false);
  });

  it("leaves tasks without a reminder untouched and drops undefined", () => {
    const without = normalizeTask(taskWithReminder(undefined));
    expect("reminder" in without).toBe(false);
  });
});
