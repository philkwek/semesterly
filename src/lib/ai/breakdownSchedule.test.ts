import { describe, expect, it } from "vitest";
import type { BreakdownStep } from "@/lib/ai/contract";
import type { ClassSlot, Semester } from "@/lib/types";
import { scheduleBreakdown, toSubtasks } from "./breakdownSchedule";

const SEM: Semester = {
  id: "sem-1",
  name: "AY26/27 Sem 2",
  school: "NUS",
  startDate: "2027-01-11",
  teachingWeeks: 13,
  recessAfterWeek: 6,
  hasReadingWeek: true,
  examWeeks: 2,
  createdAt: "2026-11-01T00:00:00+08:00",
};

function makeSlot(overrides: Partial<ClassSlot> = {}): ClassSlot {
  return {
    id: "slot-1",
    semesterId: "sem-1",
    moduleId: "mod-1",
    lessonType: "Lecture",
    classNo: "1",
    day: 3,
    start: "09:00",
    end: "13:00",
    venue: "LT1",
    weeks: [1],
    source: "manual",
    createdAt: "2026-11-01T00:00:00+08:00",
    ...overrides,
  };
}

function evenSteps(count: number): BreakdownStep[] {
  return Array.from({ length: count }, (_, i) => ({
    title: `Step ${i + 1}`,
    effortShare: 1,
  }));
}

const NOW = new Date("2027-01-11T10:00:00+08:00"); // Monday
const DUE = "2027-01-21T23:59:00+08:00"; // Thursday, 10 days later

describe("scheduleBreakdown", () => {
  it("spreads even shares across a 10-day window and puts the last step on the due day", () => {
    const scheduled = scheduleBreakdown(evenSteps(5), {
      due: DUE,
      now: NOW,
      semester: null,
      slots: [],
    });
    expect(scheduled.map((s) => s.byDate)).toEqual([
      "2027-01-13",
      "2027-01-15",
      "2027-01-17",
      "2027-01-19",
      "2027-01-21",
    ]);
    expect(scheduled.map((s) => s.label)).toEqual([
      "Wed 13 Jan",
      "Fri 15 Jan",
      "Sun 17 Jan",
      "Tue 19 Jan",
      "Thu 21 Jan",
    ]);
    expect(scheduled[0]).toEqual({
      title: "Step 1",
      byDate: "2027-01-13",
      label: "Wed 13 Jan",
      subtaskTitle: "Step 1 · by Wed 13 Jan",
    });
  });

  it("weights dates by normalised effort shares", () => {
    const steps: BreakdownStep[] = [
      { title: "Plan", effortShare: 1 },
      { title: "Draft", effortShare: 2 },
      { title: "Submit", effortShare: 7 },
    ];
    const scheduled = scheduleBreakdown(steps, {
      due: DUE,
      now: NOW,
      semester: null,
      slots: [],
    });
    expect(scheduled.map((s) => s.byDate)).toEqual([
      "2027-01-12",
      "2027-01-14",
      "2027-01-21",
    ]);
  });

  it("treats scaled shares the same as their normalised ratio", () => {
    const steps: BreakdownStep[] = [
      { title: "A", effortShare: 2 },
      { title: "B", effortShare: 4 },
      { title: "C", effortShare: 14 },
    ];
    const scaled = scheduleBreakdown(steps, {
      due: DUE,
      now: NOW,
      semester: null,
      slots: [],
    });
    expect(scaled.map((s) => s.byDate)).toEqual([
      "2027-01-12",
      "2027-01-14",
      "2027-01-21",
    ]);
  });

  it("puts every step on the due day when the task is due today", () => {
    const scheduled = scheduleBreakdown(evenSteps(3), {
      due: "2027-01-11T23:59:00+08:00",
      now: NOW,
      semester: null,
      slots: [],
    });
    expect(scheduled.map((s) => s.byDate)).toEqual([
      "2027-01-11",
      "2027-01-11",
      "2027-01-11",
    ]);
    expect(scheduled.every((s) => s.label === "Mon 11 Jan")).toBe(true);
  });

  it("puts every step on the due day when the task is overdue", () => {
    const scheduled = scheduleBreakdown(evenSteps(3), {
      due: "2027-01-09T23:59:00+08:00",
      now: NOW,
      semester: null,
      slots: [],
    });
    expect(scheduled.map((s) => s.byDate)).toEqual([
      "2027-01-09",
      "2027-01-09",
      "2027-01-09",
    ]);
    expect(scheduled[0].label).toBe("Sat 9 Jan");
  });

  it("moves a step landing on a 4h class day one day earlier", () => {
    const scheduled = scheduleBreakdown(evenSteps(5), {
      due: DUE,
      now: NOW,
      semester: SEM,
      slots: [makeSlot()], // Wednesday 2027-01-13, week 1, 4 hours
    });
    expect(scheduled.map((s) => s.byDate)).toEqual([
      "2027-01-12",
      "2027-01-15",
      "2027-01-17",
      "2027-01-19",
      "2027-01-21",
    ]);
    expect(scheduled[0].label).toBe("Tue 12 Jan");
    expect(scheduled[0].subtaskTitle).toBe("Step 1 · by Tue 12 Jan");
  });

  it("sums multiple classes on the same day when checking class hours", () => {
    const scheduled = scheduleBreakdown(evenSteps(5), {
      due: DUE,
      now: NOW,
      semester: SEM,
      slots: [
        makeSlot({ id: "s1", start: "09:00", end: "11:00" }),
        makeSlot({ id: "s2", start: "13:00", end: "15:00" }),
      ],
    });
    expect(scheduled[0].byDate).toBe("2027-01-12");
  });

  it("does not nudge when the day has fewer than 4 class hours", () => {
    const scheduled = scheduleBreakdown(evenSteps(5), {
      due: DUE,
      now: NOW,
      semester: SEM,
      slots: [makeSlot({ end: "12:00" })], // 3 hours
    });
    expect(scheduled[0].byDate).toBe("2027-01-13");
  });

  it("does not nudge when the previous day has as many class hours", () => {
    const scheduled = scheduleBreakdown(evenSteps(5), {
      due: DUE,
      now: NOW,
      semester: SEM,
      slots: [
        makeSlot({ id: "s-wed", day: 3, weeks: [1] }),
        makeSlot({ id: "s-tue", day: 2, weeks: [1] }),
      ],
    });
    expect(scheduled[0].byDate).toBe("2027-01-13");
  });

  it("does not nudge when the previous day is before today", () => {
    const steps: BreakdownStep[] = [
      { title: "A", effortShare: 1 },
      { title: "B", effortShare: 99 },
    ];
    const scheduled = scheduleBreakdown(steps, {
      due: DUE,
      now: NOW, // Monday 2027-01-11
      semester: SEM,
      slots: [makeSlot({ day: 1, start: "09:00", end: "13:00" })],
    });
    expect(scheduled[0].byDate).toBe("2027-01-11");
    expect(scheduled[1].byDate).toBe("2027-01-21");
  });

  it("ignores slots in another semester, other weeks, or when semester is null", () => {
    const otherSemester = scheduleBreakdown(evenSteps(5), {
      due: DUE,
      now: NOW,
      semester: SEM,
      slots: [makeSlot({ semesterId: "sem-other" })],
    });
    expect(otherSemester[0].byDate).toBe("2027-01-13");

    const otherWeek = scheduleBreakdown(evenSteps(5), {
      due: DUE,
      now: NOW,
      semester: SEM,
      slots: [makeSlot({ weeks: [2] })],
    });
    expect(otherWeek[0].byDate).toBe("2027-01-13");

    const noSemester = scheduleBreakdown(evenSteps(5), {
      due: DUE,
      now: NOW,
      semester: null,
      slots: [makeSlot()],
    });
    expect(noSemester[0].byDate).toBe("2027-01-13");
  });

  it("never produces decreasing dates, including on busy class days", () => {
    const slots = [
      makeSlot({ id: "s-wed", day: 3, weeks: [1] }),
      makeSlot({ id: "s-fri", day: 5, weeks: [1], start: "10:00", end: "14:00" }),
      makeSlot({ id: "s-tue", day: 2, weeks: [2] }),
    ];
    const shareSets: number[][] = [
      [1, 1, 1],
      [1, 2, 7],
      [8, 1, 1],
      [1, 5, 2, 1],
      [1, 1, 1, 1, 1],
      [0.5, 0.5, 0.5],
    ];
    const dueDates = [
      "2027-01-12T23:59:00+08:00",
      DUE,
      "2027-01-25T09:00:00+08:00",
    ];
    for (const shares of shareSets) {
      const steps: BreakdownStep[] = shares.map((effortShare, i) => ({
        title: `Step ${i + 1}`,
        effortShare,
      }));
      for (const due of dueDates) {
        const scheduled = scheduleBreakdown(steps, {
          due,
          now: NOW,
          semester: SEM,
          slots,
        });
        expect(scheduled).toHaveLength(steps.length);
        for (let i = 1; i < scheduled.length; i++) {
          expect(scheduled[i].byDate >= scheduled[i - 1].byDate).toBe(true);
        }
        expect(scheduled[0].byDate >= "2027-01-11").toBe(true);
        expect(scheduled[scheduled.length - 1].byDate).toBe(due.slice(0, 10));
      }
    }
  });

  it("builds deterministic en-GB labels such as Wed 11 Feb", () => {
    const scheduled = scheduleBreakdown(evenSteps(2), {
      due: "2026-02-11T23:59:00+08:00",
      now: new Date("2026-02-11T09:00:00+08:00"),
      semester: null,
      slots: [],
    });
    expect(scheduled[0]).toEqual({
      title: "Step 1",
      byDate: "2026-02-11",
      label: "Wed 11 Feb",
      subtaskTitle: "Step 1 · by Wed 11 Feb",
    });
  });

  it("returns an empty list for no steps", () => {
    expect(
      scheduleBreakdown([], { due: DUE, now: NOW, semester: null, slots: [] }),
    ).toEqual([]);
  });
});

describe("toSubtasks", () => {
  it("maps scheduled steps to unfinished subtasks with generated ids", () => {
    const scheduled = scheduleBreakdown(evenSteps(2), {
      due: "2027-01-21T23:59:00+08:00",
      now: NOW,
      semester: null,
      slots: [],
    });
    let counter = 0;
    const makeId = (): string => `id-${++counter}`;
    expect(toSubtasks(scheduled, makeId)).toEqual([
      { id: "id-1", title: "Step 1 · by Sat 16 Jan", done: false },
      { id: "id-2", title: "Step 2 · by Thu 21 Jan", done: false },
    ]);
  });
});
