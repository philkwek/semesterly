import { describe, expect, it } from "vitest";
import {
  REMINDER_PRESETS,
  addReminderOffset,
  customReminderMinutes,
  formatOffset,
} from "./reminderFormat";

describe("formatOffset", () => {
  it("formats minutes, hours, days and weeks", () => {
    expect(formatOffset(15)).toBe("15 min before");
    expect(formatOffset(45)).toBe("45 min before");
    expect(formatOffset(90)).toBe("90 min before");
    expect(formatOffset(60)).toBe("1 hour before");
    expect(formatOffset(120)).toBe("2 hours before");
    expect(formatOffset(180)).toBe("3 hours before");
    expect(formatOffset(1440)).toBe("1 day before");
    expect(formatOffset(2880)).toBe("2 days before");
    expect(formatOffset(10080)).toBe("1 week before");
    expect(formatOffset(20160)).toBe("2 weeks before");
  });

  it("handles invalid values defensively", () => {
    expect(formatOffset(0)).toBe("0 min before");
    expect(formatOffset(-15)).toBe("0 min before");
    expect(formatOffset(Number.NaN)).toBe("0 min before");
  });
});

describe("REMINDER_PRESETS", () => {
  it("lists the six standard offsets in order", () => {
    expect(REMINDER_PRESETS).toEqual([
      { minutes: 15, label: "15 min" },
      { minutes: 60, label: "1 hour" },
      { minutes: 180, label: "3 hours" },
      { minutes: 1440, label: "1 day" },
      { minutes: 2880, label: "2 days" },
      { minutes: 10080, label: "1 week" },
    ]);
  });
});

describe("customReminderMinutes", () => {
  it("converts positive integers by unit", () => {
    expect(customReminderMinutes("30", "minutes")).toBe(30);
    expect(customReminderMinutes("2", "hours")).toBe(120);
    expect(customReminderMinutes("3", "days")).toBe(4320);
    expect(customReminderMinutes(4, "hours")).toBe(240);
  });

  it("rejects empty, non-integer and non-positive values", () => {
    expect(customReminderMinutes("", "minutes")).toBeNull();
    expect(customReminderMinutes("0", "hours")).toBeNull();
    expect(customReminderMinutes("-5", "days")).toBeNull();
    expect(customReminderMinutes("1.5", "hours")).toBeNull();
    expect(customReminderMinutes("abc", "minutes")).toBeNull();
  });
});

describe("addReminderOffset", () => {
  it("dedupes, sorts descending and caps at 3", () => {
    expect(addReminderOffset([], 1440)).toEqual([1440]);
    expect(addReminderOffset([1440], 60)).toEqual([1440, 60]);
    expect(addReminderOffset([60, 1440], 180)).toEqual([1440, 180, 60]);
    expect(addReminderOffset([1440, 180, 60], 15)).toEqual([1440, 180, 60]);
    expect(addReminderOffset([1440], 1440)).toEqual([1440]);
    expect(addReminderOffset([], 0)).toEqual([]);
    expect(addReminderOffset([], 1.5)).toEqual([]);
  });
});
