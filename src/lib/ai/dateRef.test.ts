import { describe, expect, it } from "vitest";
import type { AiSemesterContext, DateRef } from "@/lib/ai/contract";
import { resolveDateRef, toAiSemesterContext } from "@/lib/ai/dateRef";
import { combineDateTime } from "@/lib/dates";
import type { Semester, Weekday } from "@/lib/types";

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
    acadYear: "2026-2027",
    semesterNo: 2,
    createdAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

const nus: AiSemesterContext = toAiSemesterContext(makeSem());

// Friday 15 Jan 2027, 14:00 local (SGT).
const NOW = new Date(2027, 0, 15, 14, 0);

const at = (date: string, time = "23:59") => combineDateTime(date, time);
const NONE = { due: null, allDay: false };

describe("toAiSemesterContext", () => {
  it("picks only the fields the AI needs", () => {
    expect(toAiSemesterContext(makeSem())).toEqual({
      name: "AY26/27 Sem 2",
      school: "NUS",
      startDate: "2027-01-11",
      teachingWeeks: 13,
      recessAfterWeek: 6,
      hasReadingWeek: true,
      examWeeks: 2,
    });
  });
});

describe("resolveDateRef: teachingWeek", () => {
  it("week 1 Monday at 09:00", () => {
    const ref: DateRef = { type: "teachingWeek", week: 1, day: 1, time: "09:00" };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-01-11", "09:00"),
      allDay: false,
    });
  });

  it("week 6 Friday with no time is all-day", () => {
    const ref: DateRef = { type: "teachingWeek", week: 6, day: 5 };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-02-19"),
      allDay: true,
    });
  });

  it("week 7 Monday is after recess week", () => {
    const ref: DateRef = { type: "teachingWeek", week: 7, day: 1 };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-03-01"),
      allDay: true,
    });
  });

  it("week 13 Monday is the last teaching week", () => {
    const ref: DateRef = { type: "teachingWeek", week: 13, day: 1 };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-04-12"),
      allDay: true,
    });
  });

  it("rejects out-of-range weeks", () => {
    expect(resolveDateRef(nus, { type: "teachingWeek", week: 14, day: 1 }, NOW)).toEqual(NONE);
    expect(resolveDateRef(nus, { type: "teachingWeek", week: 0, day: 1 }, NOW)).toEqual(NONE);
    expect(resolveDateRef(nus, { type: "teachingWeek", week: 1, day: 8 as Weekday }, NOW)).toEqual(NONE);
  });

  it("rejects a non-integer week or day", () => {
    expect(resolveDateRef(nus, { type: "teachingWeek", week: 1.5, day: 1 }, NOW)).toEqual(NONE);
    expect(resolveDateRef(nus, { type: "teachingWeek", week: 1, day: 2.5 as 2 }, NOW)).toEqual(
      NONE,
    );
  });

  it("returns null when there is no semester", () => {
    const ref: DateRef = { type: "teachingWeek", week: 1, day: 1 };
    expect(resolveDateRef(null, ref, NOW)).toEqual(NONE);
  });
});

describe("resolveDateRef: special periods", () => {
  it("recess Monday is 2027-02-22", () => {
    const ref: DateRef = { type: "special", period: "recess" };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({ due: at("2027-02-22"), allDay: true });
  });

  it("recess weekOffset 1 day 4 is 2027-03-04", () => {
    const ref: DateRef = { type: "special", period: "recess", weekOffset: 1, day: 4 };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({ due: at("2027-03-04"), allDay: true });
  });

  it("returns null for recess when recessAfterWeek is 0", () => {
    const sem = toAiSemesterContext(makeSem({ recessAfterWeek: 0 }));
    expect(resolveDateRef(sem, { type: "special", period: "recess" }, NOW)).toEqual(NONE);
  });

  it("reading Monday is 2027-04-19", () => {
    const ref: DateRef = { type: "special", period: "reading" };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({ due: at("2027-04-19"), allDay: true });
  });

  it("returns null for reading when there is no reading week", () => {
    const sem = toAiSemesterContext(makeSem({ hasReadingWeek: false }));
    expect(resolveDateRef(sem, { type: "special", period: "reading" }, NOW)).toEqual(NONE);
  });

  it("exam day 1 is 2027-04-26", () => {
    const ref: DateRef = { type: "special", period: "exam", day: 1 };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({ due: at("2027-04-26"), allDay: true });
  });

  it("exam weekOffset 1 day 3 is 2027-05-05", () => {
    const ref: DateRef = { type: "special", period: "exam", weekOffset: 1, day: 3 };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({ due: at("2027-05-05"), allDay: true });
  });

  it("rejects exam weekOffset >= examWeeks", () => {
    const ref: DateRef = { type: "special", period: "exam", weekOffset: 2 };
    expect(resolveDateRef(nus, ref, NOW)).toEqual(NONE);
  });

  it("exam starts right after teaching when there is no reading week", () => {
    const sem = toAiSemesterContext(makeSem({ hasReadingWeek: false }));
    const ref: DateRef = { type: "special", period: "exam" };
    expect(resolveDateRef(sem, ref, NOW)).toEqual({ due: at("2027-04-19"), allDay: true });
  });

  it("respects a 09:00 time on a special period", () => {
    const ref: DateRef = { type: "special", period: "exam", time: "09:00" };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-04-26", "09:00"),
      allDay: false,
    });
  });

  it("rejects negative/out-of-range weekOffset and invalid day", () => {
    expect(
      resolveDateRef(nus, { type: "special", period: "recess", weekOffset: -1 }, NOW),
    ).toEqual(NONE);
    expect(
      resolveDateRef(nus, { type: "special", period: "recess", weekOffset: 21 }, NOW),
    ).toEqual(NONE);
    expect(resolveDateRef(nus, { type: "special", period: "recess", day: 0 as 1 }, NOW)).toEqual(
      NONE,
    );
  });

  it("requires a semester", () => {
    expect(resolveDateRef(null, { type: "special", period: "recess" }, NOW)).toEqual(NONE);
  });
});

describe("resolveDateRef: absolute", () => {
  it("resolves a real ISO date with a valid time", () => {
    const ref: DateRef = { type: "absolute", date: "2027-01-15", time: "10:30" };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-01-15", "10:30"),
      allDay: false,
    });
  });

  it("rejects a non-existent calendar date", () => {
    expect(resolveDateRef(nus, { type: "absolute", date: "2027-02-30" }, NOW)).toEqual(NONE);
  });

  it("rejects malformed dates", () => {
    expect(resolveDateRef(nus, { type: "absolute", date: "2027-1-15" }, NOW)).toEqual(NONE);
    expect(resolveDateRef(nus, { type: "absolute", date: "not-a-date" }, NOW)).toEqual(NONE);
  });

  it("treats a bad time as all-day", () => {
    const ref: DateRef = { type: "absolute", date: "2027-01-15", time: "25:00" };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-01-15"),
      allDay: true,
    });
  });
});

describe("resolveDateRef: relative", () => {
  it("+1 day from 2027-01-15T14:00 local is 2027-01-16 all-day", () => {
    const ref: DateRef = { type: "relative", days: 1 };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-01-16"),
      allDay: true,
    });
  });

  it("supports 0 days with an explicit time", () => {
    const ref: DateRef = { type: "relative", days: 0, time: "10:00" };
    expect(resolveDateRef(nus, ref, NOW)).toEqual({
      due: at("2027-01-15", "10:00"),
      allDay: false,
    });
  });

  it("supports negative offsets and works without a semester", () => {
    const ref: DateRef = { type: "relative", days: -3 };
    expect(resolveDateRef(null, ref, NOW)).toEqual({
      due: at("2027-01-12"),
      allDay: true,
    });
  });

  it("rejects out-of-range or non-integer day counts", () => {
    expect(resolveDateRef(nus, { type: "relative", days: 367 }, NOW)).toEqual(NONE);
    expect(resolveDateRef(nus, { type: "relative", days: -367 }, NOW)).toEqual(NONE);
    expect(resolveDateRef(nus, { type: "relative", days: 1.5 }, NOW)).toEqual(NONE);
  });
});

describe("resolveDateRef: unknown and invalid input", () => {
  it("returns null for unknown refs", () => {
    expect(resolveDateRef(nus, { type: "unknown" }, NOW)).toEqual(NONE);
  });

  it("does not throw on malformed refs", () => {
    const bad = { type: "absolute", date: null } as unknown as DateRef;
    expect(resolveDateRef(nus, bad, NOW)).toEqual(NONE);
    const badSpecial = { type: "special", period: "holiday" } as unknown as DateRef;
    expect(resolveDateRef(nus, badSpecial, NOW)).toEqual(NONE);
  });
});

describe("resolveDateRef weekday", () => {
  // Friday 15 Jan 2027, 10:00 local.
  const friday = new Date(2027, 0, 15, 10, 0);
  it("plain weekday is the soonest one, today included", () => {
    expect(resolveDateRef(null, { type: "weekday", day: 5 }, friday)).toEqual({
      due: combineDateTime("2027-01-15", "23:59"),
      allDay: true,
    });
    expect(resolveDateRef(null, { type: "weekday", day: 2 }, friday).due).toBe(
      combineDateTime("2027-01-19", "23:59"),
    );
  });
  it("next skips today", () => {
    expect(resolveDateRef(null, { type: "weekday", day: 5, next: true }, friday).due).toBe(
      combineDateTime("2027-01-22", "23:59"),
    );
    expect(
      resolveDateRef(null, { type: "weekday", day: 2, next: true, time: "14:00" }, friday),
    ).toEqual({ due: combineDateTime("2027-01-19", "14:00"), allDay: false });
  });
  it("rejects an invalid day", () => {
    expect(resolveDateRef(null, { type: "weekday", day: 9 as never }, friday).due).toBeNull();
  });
});

