import { describe, expect, it } from "vitest";
import type { ClassSlot, Semester, Task } from "@/lib/types";
import {
  AGENDA_RANGE_DAYS,
  academicWeekCode,
  assignLanes,
  buildCalendarItems,
  formatRangeHeading,
  itemsByDay,
  snapToVisibleDay,
  stepDay,
  visibleWeekDays,
  type CalendarItem,
} from "@/lib/calendarItems";
import { combineDateTime, parseISODate, toISODate } from "@/lib/dates";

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

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: "mod-cs",
    title: "Problem Set 3",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 2,
    due: "2027-01-15T23:59:00+08:00",
    allDay: false,
    subtasks: [],
    source: "manual",
    createdAt: "2027-01-01T00:00:00+08:00",
    updatedAt: "2027-01-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeSlot(overrides: Partial<ClassSlot> = {}): ClassSlot {
  return {
    id: "slot-1",
    semesterId: "sem-1",
    moduleId: "mod-cs",
    lessonType: "Lecture",
    classNo: "1",
    day: 1, // Monday
    start: "10:00",
    end: "12:00",
    venue: "LT19",
    weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    source: "nusmods",
    createdAt: "2027-01-01T00:00:00+08:00",
    ...overrides,
  };
}

function classItems(items: CalendarItem[]): CalendarItem[] {
  return items.filter((item) => item.kind === "class");
}

function taskItems(items: CalendarItem[]): CalendarItem[] {
  return items.filter((item) => item.kind === "task");
}

describe("buildCalendarItems — tasks", () => {
  it("includes tasks whose due date falls inside the inclusive range", () => {
    const inside = makeTask({ id: "in", due: "2027-01-15T23:59:00+08:00" });
    const onFrom = makeTask({ id: "from", due: "2027-01-11T00:00:00+08:00" });
    const onTo = makeTask({ id: "to", due: "2027-01-17T23:59:00+08:00" });
    const before = makeTask({ id: "before", due: "2027-01-10T23:59:59+08:00" });
    const after = makeTask({ id: "after", due: "2027-01-18T00:00:00+08:00" });
    const noDue = makeTask({ id: "none", due: null });

    const items = buildCalendarItems({
      tasks: [inside, onFrom, onTo, before, after, noDue],
      slots: [],
      semester: nus,
      from: new Date(2027, 0, 11),
      to: new Date(2027, 0, 17),
    });

    expect(items.map((item) => item.task?.id).sort()).toEqual(["from", "in", "to"]);
  });

  it("creates task items with the expected shape", () => {
    const task = makeTask({ id: "t1", allDay: false, status: "done", moduleId: "mod-cs" });
    const [item] = buildCalendarItems({
      tasks: [task],
      slots: [],
      semester: nus,
      from: new Date(2027, 0, 11),
      to: new Date(2027, 0, 17),
    });

    expect(item).toBeDefined();
    expect(item.id).toBe("task:t1");
    expect(item.kind).toBe("task");
    expect(item.title).toBe("Problem Set 3");
    expect(item.start.getTime()).toBe(new Date(task.due as string).getTime());
    expect(item.end).toBeNull();
    expect(item.allDay).toBe(false);
    expect(item.moduleId).toBe("mod-cs");
    expect(item.done).toBe(true);
    expect(item.task).toBe(task);
    expect(item.slot).toBeUndefined();
    expect(toISODate(item.start)).toBe("2027-01-15");
  });

  it("preserves all-day tasks", () => {
    const task = makeTask({ id: "all-day", allDay: true, due: combineDateTime("2027-01-12", "23:59") });
    const [item] = buildCalendarItems({
      tasks: [task],
      slots: [],
      semester: nus,
      from: new Date(2027, 0, 11),
      to: new Date(2027, 0, 17),
    });
    expect(item.allDay).toBe(true);
    expect(item.done).toBe(false);
  });

  it("uses task.start as start and due as end when a start is given", () => {
    const task = makeTask({
      id: "exam",
      kind: "exam",
      start: "2027-01-13T09:00:00+08:00",
      due: "2027-01-13T11:30:00+08:00",
    });
    const [item] = buildCalendarItems({
      tasks: [task],
      slots: [],
      semester: nus,
      from: new Date(2027, 0, 11),
      to: new Date(2027, 0, 17),
    });

    expect(item.start.getTime()).toBe(new Date("2027-01-13T09:00:00+08:00").getTime());
    expect(item.end?.getTime()).toBe(new Date("2027-01-13T11:30:00+08:00").getTime());
  });

  it("falls back to due when task.start is invalid", () => {
    const task = makeTask({ id: "bad-start", start: "not-a-date", due: "2027-01-14T10:00:00+08:00" });
    const [item] = buildCalendarItems({
      tasks: [task],
      slots: [],
      semester: null,
      from: new Date(2027, 0, 11),
      to: new Date(2027, 0, 17),
    });
    expect(item.end).toBeNull();
    expect(toISODate(item.start)).toBe("2027-01-14");
  });

  it("ignores tasks with invalid due values", () => {
    const items = buildCalendarItems({
      tasks: [makeTask({ id: "bad", due: "garbage" })],
      slots: [],
      semester: nus,
      from: new Date(2027, 0, 11),
      to: new Date(2027, 0, 17),
    });
    expect(items).toEqual([]);
  });

  it("returns nothing when the range is reversed", () => {
    const items = buildCalendarItems({
      tasks: [makeTask()],
      slots: [makeSlot()],
      semester: nus,
      from: new Date(2027, 0, 17),
      to: new Date(2027, 0, 11),
    });
    expect(items).toEqual([]);
  });
});

describe("buildCalendarItems — class slot expansion", () => {
  it("expands a Monday slot across all 13 teaching weeks, skipping recess week", () => {
    const items = classItems(
      buildCalendarItems({
        tasks: [],
        slots: [makeSlot()],
        semester: nus,
        from: parseISODate("2027-01-11"),
        to: parseISODate("2027-05-09"),
      }),
    );

    expect(items).toHaveLength(13);
    const dates = items.map((item) => toISODate(item.start));
    expect(dates).toEqual([
      "2027-01-11", // W1
      "2027-01-18", // W2
      "2027-01-25", // W3
      "2027-02-01", // W4
      "2027-02-08", // W5
      "2027-02-15", // W6
      // 2027-02-22 is recess week — no class
      "2027-03-01", // W7
      "2027-03-08", // W8
      "2027-03-15", // W9
      "2027-03-22", // W10
      "2027-03-29", // W11
      "2027-04-05", // W12
      "2027-04-12", // W13
    ]);
    expect(dates).not.toContain("2027-02-22");
    expect(dates).not.toContain("2027-02-28");
  });

  it("orders classes around recess week correctly in a narrow range", () => {
    // Mon 15 Feb (W6) .. Sun 7 Mar (end of W7) spans recess week in the middle.
    const items = classItems(
      buildCalendarItems({
        tasks: [],
        slots: [makeSlot()],
        semester: nus,
        from: parseISODate("2027-02-15"),
        to: parseISODate("2027-03-07"),
      }),
    );

    expect(items.map((item) => toISODate(item.start))).toEqual(["2027-02-15", "2027-03-01"]);
    for (const item of items) {
      expect(item.id.startsWith("class:slot-1:w")).toBe(true);
      expect(item.kind).toBe("class");
      expect(item.title).toBe("Lecture · LT19");
      expect(item.allDay).toBe(false);
      expect(item.done).toBe(false);
      expect(item.moduleId).toBe("mod-cs");
      expect(item.task).toBeUndefined();
      expect(item.slot?.id).toBe("slot-1");
      expect(item.start.getHours()).toBe(10);
      expect(item.start.getMinutes()).toBe(0);
      expect(item.end?.getHours()).toBe(12);
      expect(item.end?.getMinutes()).toBe(0);
      expect(toISODate(item.end as Date)).toBe(toISODate(item.start));
    }
    expect(items[0].id).toBe("class:slot-1:w6");
    expect(items[1].id).toBe("class:slot-1:w7");
  });

  it("only expands the weeks listed on the slot", () => {
    const items = classItems(
      buildCalendarItems({
        tasks: [],
        slots: [makeSlot({ id: "odd-weeks", weeks: [1, 5, 9, 13] })],
        semester: nus,
        from: parseISODate("2027-01-01"),
        to: parseISODate("2027-05-31"),
      }),
    );
    expect(items.map((item) => toISODate(item.start))).toEqual([
      "2027-01-11",
      "2027-02-08",
      "2027-03-15",
      "2027-04-12",
    ]);
  });

  it("handles NTU/SMU recess after week 7", () => {
    const ntu = makeSem({ school: "NTU", recessAfterWeek: 7 });
    const items = classItems(
      buildCalendarItems({
        tasks: [],
        slots: [makeSlot({ weeks: [7, 8] })],
        semester: ntu,
        from: parseISODate("2027-02-22"),
        to: parseISODate("2027-03-14"),
      }),
    );
    // Week 7 Monday = 22 Feb; recess week = 1 Mar; week 8 Monday = 8 Mar.
    expect(items.map((item) => toISODate(item.start))).toEqual(["2027-02-22", "2027-03-08"]);
  });

  it("uses the slot weekday for the teaching week date", () => {
    const items = classItems(
      buildCalendarItems({
        tasks: [],
        slots: [makeSlot({ id: "wed", day: 3, start: "14:30", end: "16:15", venue: "COM1-0201", weeks: [1] })],
        semester: nus,
        from: parseISODate("2027-01-11"),
        to: parseISODate("2027-01-17"),
      }),
    );
    expect(items).toHaveLength(1);
    const [item] = items;
    expect(toISODate(item.start)).toBe("2027-01-13");
    expect(item.start.getHours()).toBe(14);
    expect(item.start.getMinutes()).toBe(30);
    expect(item.end?.getHours()).toBe(16);
    expect(item.end?.getMinutes()).toBe(15);
    expect(item.title).toBe("Lecture · COM1-0201");
  });

  it("filters classes by range like tasks", () => {
    const items = classItems(
      buildCalendarItems({
        tasks: [],
        slots: [makeSlot()],
        semester: nus,
        from: parseISODate("2027-01-11"),
        to: parseISODate("2027-01-17"),
      }),
    );
    expect(items.map((item) => toISODate(item.start))).toEqual(["2027-01-11"]);
  });

  it("ignores weeks outside 1..teachingWeeks and duplicates", () => {
    const items = classItems(
      buildCalendarItems({
        tasks: [],
        slots: [makeSlot({ weeks: [0, 1, 1, 14, 13] })],
        semester: nus,
        from: parseISODate("2027-01-01"),
        to: parseISODate("2027-06-30"),
      }),
    );
    expect(items.map((item) => toISODate(item.start))).toEqual(["2027-01-11", "2027-04-12"]);
  });

  it("emits no classes without a semester", () => {
    const items = buildCalendarItems({
      tasks: [],
      slots: [makeSlot()],
      semester: null,
      from: parseISODate("2027-01-01"),
      to: parseISODate("2027-05-31"),
    });
    expect(items).toEqual([]);
  });
});

describe("buildCalendarItems — sorting and mixing", () => {
  it("sorts tasks and classes together by start time", () => {
    const earlyTask = makeTask({ id: "early", due: "2027-01-11T09:00:00+08:00" });
    const lateTask = makeTask({ id: "late", due: "2027-01-11T23:59:00+08:00" });
    const items = buildCalendarItems({
      tasks: [lateTask, earlyTask],
      slots: [makeSlot()], // 10:00–12:00 on Monday W1
      semester: nus,
      from: parseISODate("2027-01-11"),
      to: parseISODate("2027-01-11"),
    });

    expect(items.map((item) => item.id)).toEqual(["task:early", "class:slot-1:w1", "task:late"]);
    expect(items.map((item) => item.start.getHours())).toEqual([9, 10, 23]);
  });

  it("puts a class before a task with the same start time", () => {
    const task = makeTask({ id: "same", due: "2027-01-11T10:00:00+08:00" });
    const items = buildCalendarItems({
      tasks: [task],
      slots: [makeSlot()],
      semester: nus,
      from: parseISODate("2027-01-11"),
      to: parseISODate("2027-01-11"),
    });
    expect(items.map((item) => item.kind)).toEqual(["class", "task"]);
  });
});

describe("itemsByDay", () => {
  it("groups items by their local start date and preserves order", () => {
    const monday = makeTask({ id: "mon", due: "2027-01-11T09:00:00+08:00" });
    const mondayLate = makeTask({ id: "mon-late", due: "2027-01-11T18:00:00+08:00" });
    const tuesday = makeTask({ id: "tue", due: "2027-01-12T09:00:00+08:00" });

    const items = buildCalendarItems({
      tasks: [mondayLate, tuesday, monday],
      slots: [makeSlot()],
      semester: nus,
      from: parseISODate("2027-01-11"),
      to: parseISODate("2027-01-12"),
    });

    const grouped = itemsByDay(items);
    expect(Array.from(grouped.keys())).toEqual(["2027-01-11", "2027-01-12"]);
    expect(grouped.get("2027-01-11")?.map((item) => item.id)).toEqual([
      "task:mon",
      "class:slot-1:w1",
      "task:mon-late",
    ]);
    expect(grouped.get("2027-01-12")?.map((item) => item.id)).toEqual(["task:tue"]);
  });

  it("returns an empty map for no items", () => {
    expect(itemsByDay([]).size).toBe(0);
  });
});

describe("academicWeekCode", () => {
  it("maps academic weeks to compact labels", () => {
    expect(academicWeekCode({ kind: "teaching", week: 1 })).toBe("W1");
    expect(academicWeekCode({ kind: "teaching", week: 13 })).toBe("W13");
    expect(academicWeekCode({ kind: "recess" })).toBe("R");
    expect(academicWeekCode({ kind: "reading" })).toBe("RW");
    expect(academicWeekCode({ kind: "exam", week: 2 })).toBe("E2");
    expect(academicWeekCode({ kind: "before" })).toBe("");
    expect(academicWeekCode({ kind: "after" })).toBe("");
  });
});

describe("formatRangeHeading", () => {
  it("formats single days and ranges across months and years", () => {
    expect(formatRangeHeading(parseISODate("2027-01-11"), parseISODate("2027-01-11"))).toBe(
      "11 Jan 2027",
    );
    expect(formatRangeHeading(parseISODate("2027-01-11"), parseISODate("2027-01-17"))).toBe(
      "11 – 17 Jan 2027",
    );
    expect(formatRangeHeading(parseISODate("2027-01-26"), parseISODate("2027-02-01"))).toBe(
      "26 Jan – 1 Feb 2027",
    );
    expect(formatRangeHeading(parseISODate("2026-12-29"), parseISODate("2027-01-04"))).toBe(
      "29 Dec 2026 – 4 Jan 2027",
    );
  });
});

describe("visibleWeekDays / stepDay / snapToVisibleDay", () => {
  it("returns Monday–Sunday for the desktop week containing any anchor day", () => {
    const wednesday = parseISODate("2027-01-13");
    const days = visibleWeekDays(wednesday, false, true);
    expect(days.map(toISODate)).toEqual([
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
      "2027-01-16",
      "2027-01-17",
    ]);
  });

  it("drops weekends on desktop when showWeekends is false", () => {
    const days = visibleWeekDays(parseISODate("2027-01-13"), false, false);
    expect(days.map(toISODate)).toEqual([
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
    ]);
  });

  it("returns three consecutive days on mobile starting at the anchor", () => {
    const days = visibleWeekDays(parseISODate("2027-01-14"), true, true);
    expect(days.map(toISODate)).toEqual(["2027-01-14", "2027-01-15", "2027-01-16"]);
  });

  it("skips weekends in the mobile window when showWeekends is false", () => {
    // Thu 14 Jan -> Thu, Fri, then Mon 18 Jan.
    const days = visibleWeekDays(parseISODate("2027-01-14"), true, false);
    expect(days.map(toISODate)).toEqual(["2027-01-14", "2027-01-15", "2027-01-18"]);

    // Starting on a Saturday snaps forward to Monday.
    const fromSaturday = visibleWeekDays(parseISODate("2027-01-16"), true, false);
    expect(fromSaturday.map(toISODate)).toEqual(["2027-01-18", "2027-01-19", "2027-01-20"]);
  });

  it("steps over weekends only when they are hidden", () => {
    const friday = parseISODate("2027-01-15");
    expect(toISODate(stepDay(friday, 1, true))).toBe("2027-01-16");
    expect(toISODate(stepDay(friday, 1, false))).toBe("2027-01-18");
    expect(toISODate(stepDay(parseISODate("2027-01-18"), -1, false))).toBe("2027-01-15");
    expect(toISODate(snapToVisibleDay(parseISODate("2027-01-17"), false))).toBe("2027-01-18");
    expect(toISODate(snapToVisibleDay(parseISODate("2027-01-17"), true))).toBe("2027-01-17");
  });

  it("pages the mobile window forward and backward without gaps", () => {
    const first = visibleWeekDays(parseISODate("2027-01-14"), true, true); // Thu–Sat
    const nextAnchor = stepDay(first[first.length - 1], 1, true); // Sun
    expect(visibleWeekDays(nextAnchor, true, true).map(toISODate)).toEqual([
      "2027-01-17",
      "2027-01-18",
      "2027-01-19",
    ]);
    const prevAnchor = stepDay(first[0], -1, true); // Wed
    expect(visibleWeekDays(prevAnchor, true, true).map(toISODate)).toEqual([
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
    ]);
  });
});

describe("assignLanes", () => {
  it("returns an empty array for no intervals", () => {
    expect(assignLanes([])).toEqual([]);
  });

  it("keeps non-overlapping blocks in a single lane", () => {
    expect(
      assignLanes([
        { startMs: 0, endMs: 10 },
        { startMs: 10, endMs: 20 },
        { startMs: 25, endMs: 30 },
      ]),
    ).toEqual([
      { lane: 0, lanes: 1 },
      { lane: 0, lanes: 1 },
      { lane: 0, lanes: 1 },
    ]);
  });

  it("splits overlapping blocks into lanes and shares the cluster lane count", () => {
    expect(
      assignLanes([
        { startMs: 0, endMs: 60 },
        { startMs: 30, endMs: 90 },
        { startMs: 70, endMs: 80 }, // overlaps only the second block, but same cluster
        { startMs: 120, endMs: 130 },
      ]),
    ).toEqual([
      { lane: 0, lanes: 2 },
      { lane: 1, lanes: 2 },
      { lane: 0, lanes: 2 },
      { lane: 0, lanes: 1 },
    ]);
  });

  it("uses three lanes for three simultaneous blocks", () => {
    expect(
      assignLanes([
        { startMs: 0, endMs: 100 },
        { startMs: 10, endMs: 90 },
        { startMs: 20, endMs: 80 },
      ]),
    ).toEqual([
      { lane: 0, lanes: 3 },
      { lane: 1, lanes: 3 },
      { lane: 2, lanes: 3 },
    ]);
  });
});

describe("AGENDA_RANGE_DAYS", () => {
  it("covers the next 30 days", () => {
    expect(AGENDA_RANGE_DAYS).toBe(30);
  });
});

describe("visibleWeekDays with Sunday week start", () => {
  it("returns Sunday–Saturday on desktop", () => {
    const wednesday = parseISODate("2027-01-13");
    const days = visibleWeekDays(wednesday, false, true, "sunday");
    expect(days.map(toISODate)).toEqual([
      "2027-01-10",
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
      "2027-01-16",
    ]);
  });

  it("shows Monday–Friday when weekends are hidden", () => {
    const days = visibleWeekDays(parseISODate("2027-01-13"), false, false, "sunday");
    expect(days.map(toISODate)).toEqual([
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
    ]);
  });
});

describe("buildCalendarItems — overnight events", () => {
  it("shows an event in the week it starts", () => {
    const event = makeTask({
      start: "2027-01-17T22:00:00+08:00",
      due: "2027-01-18T01:00:00+08:00",
    });
    const items = buildCalendarItems({
      tasks: [event],
      slots: [],
      semester: nus,
      from: parseISODate("2027-01-11"),
      to: parseISODate("2027-01-17"),
    });
    expect(items).toHaveLength(1);
  });
});
