import { describe, expect, it } from "vitest";
import type { ClassSlot, Weekday } from "@/lib/types";
import {
  computeHourRange,
  computeTimetableDays,
  formatCompactWeeks,
  layoutDaySlots,
  parseTimeToMinutes,
} from "./timetableLayout";

function makeSlot(overrides: Partial<ClassSlot> & { id: string; day: Weekday; start: string; end: string }): ClassSlot {
  return {
    semesterId: "sem-1",
    moduleId: "mod-1",
    lessonType: "Lecture",
    classNo: "1",
    venue: "LT19",
    weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    source: "manual",
    createdAt: "2027-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("parseTimeToMinutes", () => {
  it("parses HH:mm and HHmm formats", () => {
    expect(parseTimeToMinutes("08:00")).toBe(480);
    expect(parseTimeToMinutes("14:30")).toBe(870);
    expect(parseTimeToMinutes("0930")).toBe(570);
    expect(parseTimeToMinutes("2100")).toBe(1260);
    expect(parseTimeToMinutes("00:00")).toBe(0);
  });
});

describe("computeHourRange", () => {
  it("defaults to 8..18 when empty or within range", () => {
    expect(computeHourRange([])).toEqual({ startHour: 8, endHour: 18 });
    expect(
      computeHourRange([makeSlot({ id: "1", day: 1, start: "10:00", end: "12:00" })]),
    ).toEqual({ startHour: 8, endHour: 18 });
  });

  it("expands to include earlier and later classes", () => {
    expect(
      computeHourRange([
        makeSlot({ id: "1", day: 1, start: "07:30", end: "09:00" }),
        makeSlot({ id: "2", day: 2, start: "18:00", end: "20:30" }),
      ]),
    ).toEqual({ startHour: 7, endHour: 21 });
  });
});

describe("computeTimetableDays", () => {
  it("always returns Mon–Fri by default", () => {
    expect(computeTimetableDays([])).toEqual([1, 2, 3, 4, 5]);
    expect(
      computeTimetableDays([makeSlot({ id: "1", day: 3, start: "10:00", end: "12:00" })]),
    ).toEqual([1, 2, 3, 4, 5]);
  });

  it("appends Sat and/or Sun when present", () => {
    expect(
      computeTimetableDays([makeSlot({ id: "1", day: 6, start: "10:00", end: "12:00" })]),
    ).toEqual([1, 2, 3, 4, 5, 6]);
    expect(
      computeTimetableDays([
        makeSlot({ id: "1", day: 7, start: "10:00", end: "12:00" }),
      ]),
    ).toEqual([1, 2, 3, 4, 5, 7]);
    expect(
      computeTimetableDays([
        makeSlot({ id: "1", day: 6, start: "10:00", end: "12:00" }),
        makeSlot({ id: "2", day: 7, start: "14:00", end: "16:00" }),
      ]),
    ).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("formatCompactWeeks", () => {
  it("returns null for full semester weeks", () => {
    expect(formatCompactWeeks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 13)).toBeNull();
  });

  it("detects odd and even weeks", () => {
    expect(formatCompactWeeks([1, 3, 5, 7, 9, 11, 13], 13)).toBe("Odd wks");
    expect(formatCompactWeeks([2, 4, 6, 8, 10, 12], 13)).toBe("Even wks");
  });

  it("formats arbitrary ranges compactly", () => {
    expect(formatCompactWeeks([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 13)).toBe("Wks 3–13");
    expect(formatCompactWeeks([5], 13)).toBe("Wk 5");
    expect(formatCompactWeeks([1, 3, 5], 13)).toBe("Wks 1, 3, 5");
  });

  it("returns null when no weeks are in range", () => {
    expect(formatCompactWeeks([], 13)).toBeNull();
    expect(formatCompactWeeks([15], 13)).toBeNull();
  });
});

describe("layoutDaySlots", () => {
  it("sorts slots and assigns overlap lanes", () => {
    const a = makeSlot({ id: "a", day: 1, start: "10:00", end: "12:00" });
    const b = makeSlot({ id: "b", day: 1, start: "10:00", end: "12:00" });
    const c = makeSlot({ id: "c", day: 1, start: "12:00", end: "14:00" });

    const laid = layoutDaySlots([c, b, a]);
    expect(laid.map((x) => x.slot.id)).toEqual(["a", "b", "c"]);
    expect(laid[0]).toMatchObject({ lane: 0, lanes: 2 });
    expect(laid[1]).toMatchObject({ lane: 1, lanes: 2 });
    expect(laid[2]).toMatchObject({ lane: 0, lanes: 1 });
  });
});
