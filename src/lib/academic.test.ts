import { describe, expect, it } from "vitest";
import type { Semester } from "@/lib/types";
import {
  SCHOOL_PRESETS,
  dateForTeachingWeekday,
  getAcademicWeek,
  guessNusSemester,
  semesterEnd,
  teachingWeekStart,
  weekLabel,
  weekOptions,
} from "@/lib/academic";
import { parseISODate, toISODate } from "@/lib/dates";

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

const nus = makeSem();

describe("SCHOOL_PRESETS", () => {
  it("matches the school calendars", () => {
    expect(SCHOOL_PRESETS.NUS).toEqual({
      teachingWeeks: 13,
      recessAfterWeek: 6,
      hasReadingWeek: true,
      examWeeks: 2,
    });
    expect(SCHOOL_PRESETS.NTU).toEqual({
      teachingWeeks: 13,
      recessAfterWeek: 7,
      hasReadingWeek: true,
      examWeeks: 2,
    });
    expect(SCHOOL_PRESETS.SMU).toEqual({
      teachingWeeks: 13,
      recessAfterWeek: 7,
      hasReadingWeek: true,
      examWeeks: 2,
    });
    expect(SCHOOL_PRESETS.Other).toEqual({
      teachingWeeks: 13,
      recessAfterWeek: 6,
      hasReadingWeek: true,
      examWeeks: 2,
    });
  });
});

describe("teachingWeekStart / dateForTeachingWeekday (NUS 2027-01-11)", () => {
  it("puts week 1 on the start date", () => {
    expect(toISODate(teachingWeekStart(nus, 1))).toBe("2027-01-11");
  });

  it("puts week 6 on 15 Feb, recess on 22 Feb and week 7 on 1 Mar", () => {
    expect(toISODate(teachingWeekStart(nus, 6))).toBe("2027-02-15");
    const recessMonday = new Date(2027, 1, 22); // 22 Feb 2027
    expect(getAcademicWeek(nus, recessMonday)).toEqual({ kind: "recess" });
    expect(toISODate(teachingWeekStart(nus, 7))).toBe("2027-03-01");
  });

  it("shifts every teaching week after recess by one calendar week", () => {
    const starts = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((w) =>
      toISODate(teachingWeekStart(nus, w)),
    );
    expect(starts).toEqual([
      "2027-01-11",
      "2027-01-18",
      "2027-01-25",
      "2027-02-01",
      "2027-02-08",
      "2027-02-15",
      "2027-03-01",
      "2027-03-08",
      "2027-03-15",
      "2027-03-22",
      "2027-03-29",
      "2027-04-05",
      "2027-04-12",
    ]);
  });

  it("computes weekday dates within a teaching week", () => {
    expect(toISODate(dateForTeachingWeekday(nus, 1, 1))).toBe("2027-01-11");
    expect(toISODate(dateForTeachingWeekday(nus, 1, 5))).toBe("2027-01-15");
    expect(toISODate(dateForTeachingWeekday(nus, 1, 7))).toBe("2027-01-17");
    expect(toISODate(dateForTeachingWeekday(nus, 6, 5))).toBe("2027-02-19");
    expect(toISODate(dateForTeachingWeekday(nus, 7, 1))).toBe("2027-03-01");
    expect(toISODate(dateForTeachingWeekday(nus, 7, 5))).toBe("2027-03-05");
    expect(toISODate(dateForTeachingWeekday(nus, 13, 7))).toBe("2027-04-18");
  });

  it("does not shift when recessAfterWeek is 0", () => {
    const sem = makeSem({ recessAfterWeek: 0 });
    expect(toISODate(teachingWeekStart(sem, 7))).toBe("2027-02-22");
    expect(toISODate(teachingWeekStart(sem, 13))).toBe("2027-04-05");
  });

  it("shifts after week 7 for NTU/SMU", () => {
    const ntu = makeSem({ school: "NTU", recessAfterWeek: 7 });
    expect(toISODate(teachingWeekStart(ntu, 7))).toBe("2027-02-22");
    expect(toISODate(teachingWeekStart(ntu, 8))).toBe("2027-03-08");
    expect(getAcademicWeek(ntu, new Date(2027, 2, 1))).toEqual({ kind: "recess" });
    expect(getAcademicWeek(ntu, new Date(2027, 2, 8))).toEqual({ kind: "teaching", week: 8 });
  });
});

describe("getAcademicWeek across the whole NUS semester", () => {
  const cases: Array<[string, ReturnType<typeof getAcademicWeek>]> = [
    ["2027-01-10", { kind: "before" }],
    ["2027-01-11", { kind: "teaching", week: 1 }],
    ["2027-01-17", { kind: "teaching", week: 1 }],
    ["2027-01-18", { kind: "teaching", week: 2 }],
    ["2027-02-15", { kind: "teaching", week: 6 }],
    ["2027-02-21", { kind: "teaching", week: 6 }],
    ["2027-02-22", { kind: "recess" }],
    ["2027-02-28", { kind: "recess" }],
    ["2027-03-01", { kind: "teaching", week: 7 }],
    ["2027-04-12", { kind: "teaching", week: 13 }],
    ["2027-04-18", { kind: "teaching", week: 13 }],
    ["2027-04-19", { kind: "reading" }],
    ["2027-04-25", { kind: "reading" }],
    ["2027-04-26", { kind: "exam", week: 1 }],
    ["2027-05-02", { kind: "exam", week: 1 }],
    ["2027-05-03", { kind: "exam", week: 2 }],
    ["2027-05-09", { kind: "exam", week: 2 }],
    ["2027-05-10", { kind: "after" }],
  ];

  for (const [date, expected] of cases) {
    it(`${date} -> ${weekLabel(expected)}`, () => {
      expect(getAcademicWeek(nus, parseISODate(date))).toEqual(expected);
      // Also at a non-midnight local time
      expect(getAcademicWeek(nus, new Date(`${date}T23:30:00+08:00`))).toEqual(expected);
    });
  }
});

describe("getAcademicWeek with optional phases", () => {
  it("handles semesters without recess", () => {
    const sem = makeSem({ recessAfterWeek: 0 });
    // Weeks 1..13 run consecutively; week 6 starts 2027-02-15, week 7 2027-02-22
    expect(getAcademicWeek(sem, parseISODate("2027-02-22"))).toEqual({ kind: "teaching", week: 7 });
    expect(getAcademicWeek(sem, parseISODate("2027-04-05"))).toEqual({ kind: "teaching", week: 13 });
    expect(getAcademicWeek(sem, parseISODate("2027-04-12"))).toEqual({ kind: "reading" });
    expect(getAcademicWeek(sem, parseISODate("2027-04-26"))).toEqual({ kind: "exam", week: 2 });
  });

  it("handles semesters without a reading week", () => {
    const sem = makeSem({ hasReadingWeek: false });
    expect(getAcademicWeek(sem, parseISODate("2027-04-19"))).toEqual({ kind: "exam", week: 1 });
    expect(getAcademicWeek(sem, parseISODate("2027-04-26"))).toEqual({ kind: "exam", week: 2 });
    expect(getAcademicWeek(sem, parseISODate("2027-05-03"))).toEqual({ kind: "after" });
  });

  it("handles zero exam weeks", () => {
    const sem = makeSem({ examWeeks: 0, hasReadingWeek: false });
    expect(getAcademicWeek(sem, parseISODate("2027-04-18"))).toEqual({ kind: "teaching", week: 13 });
    expect(getAcademicWeek(sem, parseISODate("2027-04-19"))).toEqual({ kind: "after" });
  });
});

describe("weekLabel", () => {
  it("labels every kind", () => {
    expect(weekLabel({ kind: "teaching", week: 7 })).toBe("Week 7");
    expect(weekLabel({ kind: "recess" })).toBe("Recess Week");
    expect(weekLabel({ kind: "reading" })).toBe("Reading Week");
    expect(weekLabel({ kind: "exam", week: 1 })).toBe("Exam Week 1");
    expect(weekLabel({ kind: "before" })).toBe("Before semester");
    expect(weekLabel({ kind: "after" })).toBe("Semester ended");
  });
});

describe("semesterEnd", () => {
  it("returns the Sunday at the end of exam week 2", () => {
    expect(toISODate(semesterEnd(nus))).toBe("2027-05-09");
    expect(semesterEnd(nus).getDay()).toBe(0);
  });

  it("handles semesters without recess or reading week", () => {
    const sem = makeSem({ recessAfterWeek: 0, hasReadingWeek: false, teachingWeeks: 2, examWeeks: 0 });
    // 2 weeks from Mon 2027-01-11 -> ends Sun 2027-01-24
    expect(toISODate(semesterEnd(sem))).toBe("2027-01-24");
  });

  it("handles a one-week reading/exam configuration", () => {
    const sem = makeSem({ teachingWeeks: 13, recessAfterWeek: 6, hasReadingWeek: true, examWeeks: 1 });
    expect(toISODate(semesterEnd(sem))).toBe("2027-05-02");
  });
});

describe("guessNusSemester", () => {
  it("returns AY26/27 Sem 2 during Dec 2026 and Jan 2027", () => {
    const dec = guessNusSemester(new Date("2026-12-15T12:00:00+08:00"));
    expect(dec).toEqual({
      name: "AY26/27 Sem 2",
      acadYear: "2026-2027",
      semesterNo: 2,
      startDate: "2027-01-11",
    });
    expect(guessNusSemester(new Date("2027-01-11T08:00:00+08:00"))).toEqual(dec);
    expect(guessNusSemester(new Date("2027-05-20T08:00:00+08:00"))).toEqual(dec);
  });

  it("returns Sem 1 of the current AY from June to November", () => {
    for (const month of [5, 6, 7, 8, 9, 10]) {
      const g = guessNusSemester(new Date(2027, month, 15, 12, 0));
      expect(g.name).toBe("AY27/28 Sem 1");
      expect(g.acadYear).toBe("2027-2028");
      expect(g.semesterNo).toBe(1);
      expect(g.startDate).toBe("2027-08-09"); // 2nd Monday of Aug 2027
    }
  });

  it("computes second Mondays for several years", () => {
    expect(guessNusSemester(new Date(2026, 7, 20)).startDate).toBe("2026-08-10");
    expect(guessNusSemester(new Date(2025, 7, 20)).startDate).toBe("2025-08-11");
    expect(guessNusSemester(new Date(2026, 0, 5)).startDate).toBe("2026-01-12");
    expect(guessNusSemester(new Date(2028, 0, 5)).startDate).toBe("2028-01-10");
  });

  it("starts December as Sem 2 of the AY beginning that year", () => {
    const g = guessNusSemester(new Date("2027-12-01T09:00:00+08:00"));
    expect(g.name).toBe("AY27/28 Sem 2");
    expect(g.acadYear).toBe("2027-2028");
    expect(g.semesterNo).toBe(2);
    expect(g.startDate).toBe("2028-01-10");
  });
});

describe("weekOptions", () => {
  it("returns an option for each teaching week", () => {
    const options = weekOptions(nus);
    expect(options).toHaveLength(13);
    expect(options[0]).toEqual({ value: 1, label: "Week 1" });
    expect(options[12]).toEqual({ value: 13, label: "Week 13" });
    expect(options.map((o) => o.value)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it("respects a custom teachingWeeks count", () => {
    expect(weekOptions(makeSem({ teachingWeeks: 8 }))).toHaveLength(8);
    expect(weekOptions(makeSem({ teachingWeeks: 0 }))).toEqual([]);
  });
});
