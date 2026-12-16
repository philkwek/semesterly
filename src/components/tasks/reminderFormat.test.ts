import { describe, expect, it } from "vitest";
import type { TaskReminder, TaskReminderItem, TypeReminderSetting } from "@/lib/types";
import {
  addReminderItem,
  defaultReminderAt,
  defaultReminderItems,
  formatBeforeMinutes,
  formatReminderItem,
  hasReminderItem,
  initialTaskReminder,
  isReminderItemPast,
  minutesFromAmount,
  prepareReminderForSave,
  summarizeReminder,
} from "./reminderFormat";

// Tests run with TZ=Asia/Singapore (UTC+8, no DST).
const NOW = new Date("2027-01-15T12:00:00+08:00");
const AT_EXAMPLE = "2025-12-16T09:00:00+08:00";

function setting(overrides: Partial<TypeReminderSetting> = {}): TypeReminderSetting {
  return { enabled: true, offsets: [1440], ...overrides };
}

describe("formatBeforeMinutes", () => {
  it("uses the largest whole unit", () => {
    expect(formatBeforeMinutes(15)).toBe("15 min before");
    expect(formatBeforeMinutes(60)).toBe("1 hour before");
    expect(formatBeforeMinutes(180)).toBe("3 hours before");
    expect(formatBeforeMinutes(1440)).toBe("1 day before");
    expect(formatBeforeMinutes(2880)).toBe("2 days before");
    expect(formatBeforeMinutes(10080)).toBe("1 week before");
    expect(formatBeforeMinutes(90)).toBe("90 min before");
  });
});

describe("formatReminderItem", () => {
  it("formats before and at items", () => {
    expect(formatReminderItem({ type: "before", minutes: 60 })).toBe("1 hour before");
    expect(formatReminderItem({ type: "at", at: AT_EXAMPLE })).toBe("Tue 16 Dec 09:00");
  });
});

describe("summarizeReminder", () => {
  it("summarizes default reminders from the current kind setting", () => {
    expect(summarizeReminder(null, setting())).toBe("Default · 1 day before");
    expect(
      summarizeReminder({ mode: "default", items: [] }, setting({ offsets: [1440, 60] })),
    ).toBe("Default · 1 day before, 1 hour before");
  });

  it("shows Default · Off when disabled or without offsets", () => {
    expect(summarizeReminder(null, setting({ enabled: false }))).toBe("Default · Off");
    expect(summarizeReminder(null, setting({ offsets: [] }))).toBe("Default · Off");
    expect(summarizeReminder(null, undefined)).toBe("Default · Off");
  });

  it("summarizes off and custom modes", () => {
    expect(summarizeReminder({ mode: "off", items: [] }, setting())).toBe("Off");
    const items: TaskReminderItem[] = [
      { type: "before", minutes: 60 },
      { type: "at", at: AT_EXAMPLE },
    ];
    expect(summarizeReminder({ mode: "custom", items }, setting())).toBe(
      "1 hour before, Tue 16 Dec 09:00",
    );
    expect(summarizeReminder({ mode: "custom", items: [] }, setting())).toBe("None");
  });
});

describe("adding and deduping items", () => {
  it("dedupes before items and at items by instant", () => {
    const items: TaskReminderItem[] = [{ type: "before", minutes: 60 }];
    expect(addReminderItem(items, { type: "before", minutes: 60 })).toBe(items);
    expect(hasReminderItem(items, { type: "before", minutes: 60 })).toBe(true);

    const atItems: TaskReminderItem[] = [{ type: "at", at: "2026-12-16T09:00:00+08:00" }];
    // Same instant written in UTC.
    expect(addReminderItem(atItems, { type: "at", at: "2026-12-16T01:00:00Z" })).toBe(atItems);
  });

  it("caps the list at three items", () => {
    let items: TaskReminderItem[] = [];
    items = addReminderItem(items, { type: "before", minutes: 15 });
    items = addReminderItem(items, { type: "before", minutes: 60 });
    items = addReminderItem(items, { type: "before", minutes: 180 });
    const again = addReminderItem(items, { type: "before", minutes: 1440 });
    expect(again).toBe(items);
    expect(again).toHaveLength(3);
  });

  it("prefills custom items from the kind's default offsets", () => {
    expect(
      defaultReminderItems(setting({ offsets: [1440, 60, 1440, 15, 5] })),
    ).toEqual([
      { type: "before", minutes: 1440 },
      { type: "before", minutes: 60 },
      { type: "before", minutes: 15 },
    ]);
    expect(defaultReminderItems(undefined)).toEqual([]);
  });
});

describe("isReminderItemPast", () => {
  it("compares before items against due - minutes", () => {
    // 12:30 due, 60 minutes before = 11:30 (past).
    expect(
      isReminderItemPast(
        { type: "before", minutes: 60 },
        "2027-01-15T12:30:00+08:00",
        NOW,
      ),
    ).toBe(true);
    // 14:00 due, 60 minutes before = 13:00 (future).
    expect(
      isReminderItemPast(
        { type: "before", minutes: 60 },
        "2027-01-15T14:00:00+08:00",
        NOW,
      ),
    ).toBe(false);
    expect(isReminderItemPast({ type: "before", minutes: 60 }, null, NOW)).toBe(false);
  });

  it("compares at items against now", () => {
    expect(isReminderItemPast({ type: "at", at: "2027-01-15T11:00:00+08:00" }, null, NOW)).toBe(
      true,
    );
    expect(isReminderItemPast({ type: "at", at: "2027-01-15T13:00:00+08:00" }, null, NOW)).toBe(
      false,
    );
    expect(isReminderItemPast({ type: "at", at: "not-a-date" }, null, NOW)).toBe(false);
  });
});

describe("task reminder state and save shape", () => {
  it("loads an existing task reminder into editable state", () => {
    expect(initialTaskReminder(undefined)).toEqual({ mode: "default", items: [] });
    expect(initialTaskReminder(null)).toEqual({ mode: "default", items: [] });
    expect(initialTaskReminder({ mode: "default", items: [] })).toEqual({
      mode: "default",
      items: [],
    });
    const custom: TaskReminder = {
      mode: "custom",
      items: [{ type: "before", minutes: 30 }],
    };
    expect(initialTaskReminder(custom)).toEqual(custom);
  });

  it("stores null for default and a cleaned object otherwise", () => {
    expect(prepareReminderForSave({ mode: "default", items: [] })).toBeNull();
    expect(prepareReminderForSave({ mode: "off", items: [] })).toEqual({
      mode: "off",
      items: [],
    });
    expect(
      prepareReminderForSave({
        mode: "custom",
        items: [
          { type: "before", minutes: 60 },
          { type: "before", minutes: 60 },
          { type: "before", minutes: 15 },
          { type: "before", minutes: 180 },
          { type: "before", minutes: 1440 },
        ],
      }),
    ).toEqual({
      mode: "custom",
      items: [
        { type: "before", minutes: 60 },
        { type: "before", minutes: 15 },
        { type: "before", minutes: 180 },
      ],
    });
  });
});

describe("custom amount and default at time", () => {
  it("converts amounts to whole minutes", () => {
    expect(minutesFromAmount(15, "minutes")).toBe(15);
    expect(minutesFromAmount(2, "hours")).toBe(120);
    expect(minutesFromAmount(1.5, "days")).toBe(2160);
    expect(minutesFromAmount(0, "minutes")).toBeNull();
    expect(minutesFromAmount(-1, "hours")).toBeNull();
    expect(minutesFromAmount(0.4, "minutes")).toBeNull();
  });

  it("defaults at-reminder inputs to the next full hour", () => {
    expect(defaultReminderAt(new Date("2027-01-15T12:34:00+08:00"))).toEqual({
      date: "2027-01-15",
      time: "13:00",
    });
    expect(defaultReminderAt(new Date("2027-01-15T23:30:00+08:00"))).toEqual({
      date: "2027-01-16",
      time: "00:00",
    });
  });
});
