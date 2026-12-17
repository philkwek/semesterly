import { describe, expect, it } from "vitest";
import type { RuleAiResult } from "@/lib/ai/contract";
import type { ClassSlot, Module, Semester } from "@/lib/types";
import { buildRuleDraft, type RuleDraft } from "./ruleDraft";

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

function makeModule(overrides: Partial<Module> = {}): Module {
  return {
    id: "mod-cs",
    semesterId: "sem-1",
    code: "CS2040S",
    name: "Data Structures and Algorithms",
    color: "blue",
    archived: false,
    createdAt: "2026-11-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeSlot(overrides: Partial<ClassSlot> = {}): ClassSlot {
  return {
    id: "slot-1",
    semesterId: "sem-1",
    moduleId: "mod-cs",
    lessonType: "Tutorial",
    classNo: "T01",
    day: 2,
    start: "10:00",
    end: "11:00",
    venue: "COM1",
    weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    source: "nusmods",
    createdAt: "2026-11-01T00:00:00+08:00",
    ...overrides,
  };
}

const MODULES: Module[] = [
  makeModule(),
  makeModule({ id: "mod-ma", code: "MA1521", name: "Calculus for Computing" }),
];

function baseResult(overrides: Partial<RuleAiResult> = {}): RuleAiResult {
  return {
    moduleCode: "CS2040S",
    titleTemplate: "{code} Tutorial {week} prep",
    kind: "tutorial",
    priority: 3,
    notes: "",
    weeks: null,
    dueTime: null,
    schedule: { type: "days", days: [2] },
    ...overrides,
  };
}

function draftOf(res: ReturnType<typeof buildRuleDraft>): RuleDraft {
  if ("error" in res) throw new Error(`expected draft, got error: ${res.error}`);
  return res.draft;
}

describe("buildRuleDraft — days schedule", () => {
  it("uses days as given and defaults weeks to every teaching week and dueTime to 23:59", () => {
    const res = buildRuleDraft(
      baseResult({ moduleCode: "cs2040s", schedule: { type: "days", days: [3, 1, 3] } }),
      { modules: MODULES, slots: [], semester: SEM },
    );
    expect(res).toEqual({
      draft: {
        moduleId: "mod-cs",
        titleTemplate: "{code} Tutorial {week} prep",
        kind: "tutorial",
        priority: 3,
        notes: "",
        weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
        days: [1, 3],
        dueTime: "23:59",
        classSlotId: null,
      },
      warnings: [],
    });
  });

  it("keeps explicit weeks and dueTime and allows no module", () => {
    const res = buildRuleDraft(
      baseResult({
        moduleCode: null,
        titleTemplate: "{module} review {week}",
        kind: "reading",
        priority: 2,
        notes: "Chapter by chapter",
        weeks: [5, 2, 2],
        dueTime: "20:00",
        schedule: { type: "days", days: [7] },
      }),
      { modules: MODULES, slots: [], semester: SEM },
    );
    expect(draftOf(res)).toEqual({
      moduleId: null,
      titleTemplate: "{module} review {week}",
      kind: "reading",
      priority: 2,
      notes: "Chapter by chapter",
      weeks: [2, 5],
      days: [7],
      dueTime: "20:00",
      classSlotId: null,
    });
  });

  it("matches module codes case-insensitively and ignores archived modules", () => {
    const modules = [
      makeModule({ id: "mod-archived", code: "MA1521", archived: true }),
      makeModule({ id: "mod-active", code: "ma1521", archived: false }),
    ];
    const found = buildRuleDraft(
      baseResult({ moduleCode: "MA1521", schedule: { type: "days", days: [1] } }),
      { modules, slots: [], semester: SEM },
    );
    expect(draftOf(found).moduleId).toBe("mod-active");

    const archivedOnly = buildRuleDraft(
      baseResult({
        moduleCode: "ST2334",
        schedule: { type: "days", days: [1] },
      }),
      {
        modules: [makeModule({ id: "mod-st", code: "ST2334", archived: true })],
        slots: [],
        semester: SEM,
      },
    );
    expect(draftOf(archivedOnly).moduleId).toBeNull();
  });

  it("filters weeks outside 1..teachingWeeks and errors when none remain", () => {
    const filtered = buildRuleDraft(
      baseResult({ weeks: [0, 2, 14, 14, 3], schedule: { type: "days", days: [1] } }),
      { modules: MODULES, slots: [], semester: SEM },
    );
    expect(draftOf(filtered).weeks).toEqual([2, 3]);

    const empty = buildRuleDraft(
      baseResult({ weeks: [0, 14], schedule: { type: "days", days: [1] } }),
      { modules: MODULES, slots: [], semester: SEM },
    );
    expect(empty).toEqual({ error: "No teaching weeks left for this automation." });
  });
});

describe("buildRuleDraft — relativeToClass schedule", () => {
  it("maps a Tue tutorial offset -1 to Mon with the tutorial's weeks (3-13)", () => {
    const slot = makeSlot();
    const res = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [slot], semester: SEM },
    );
    expect(res).toEqual({
      draft: {
        moduleId: "mod-cs",
        titleTemplate: "{code} Tutorial {week} prep",
        kind: "tutorial",
        priority: 3,
        notes: "",
        weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
        days: [1],
        dueTime: "23:59",
        classSlotId: "slot-1",
      },
      warnings: [],
    });
  });

  it("maps a Mon lecture offset -1 to Sun, shifts weeks by -1 and warns about recess week", () => {
    const lecture = makeSlot({
      id: "slot-lec",
      lessonType: "Lecture",
      day: 1,
      start: "14:00",
      end: "16:00",
      weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    });
    const res = buildRuleDraft(
      baseResult({
        titleTemplate: "{code} Lecture {week} recording",
        kind: "lecture",
        schedule: { type: "relativeToClass", lessonType: "Lecture", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [lecture], semester: SEM },
    );
    expect(draftOf(res)).toEqual({
      moduleId: "mod-cs",
      titleTemplate: "{code} Lecture {week} recording",
      kind: "lecture",
      priority: 3,
      notes: "",
      weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      days: [7],
      dueTime: "23:59",
      classSlotId: "slot-lec",
    });
    if ("error" in res) throw new Error(res.error);
    expect(res.warnings).toEqual([
      "The task before week 7's class lands in week 6, not recess week — check it in the preview.",
    ]);
  });

  it("omits the recess warning when recessAfterWeek is 0", () => {
    const lecture = makeSlot({
      id: "slot-lec",
      lessonType: "Lecture",
      day: 1,
      weeks: [1, 2, 3, 4, 5, 6, 7, 8],
    });
    const res = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Lecture", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [lecture], semester: { ...SEM, recessAfterWeek: 0 } },
    );
    if ("error" in res) throw new Error(res.error);
    expect(res.warnings).toEqual([]);
    expect(res.draft.weeks).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("does not warn about recess when the shifted rule has no class in week recessAfterWeek+1", () => {
    const lecture = makeSlot({
      id: "slot-lec",
      lessonType: "Lecture",
      day: 1,
      weeks: [1, 2, 3, 4, 5, 6],
    });
    const res = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Lecture", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [lecture], semester: SEM },
    );
    if ("error" in res) throw new Error(res.error);
    expect(res.warnings).toEqual([]);
    expect(res.draft.weeks).toEqual([1, 2, 3, 4, 5]);
  });

  it("shifts by +1 when the task lands in the next week", () => {
    const sundayLab = makeSlot({
      id: "slot-sun",
      lessonType: "Laboratory",
      day: 7,
      weeks: [1, 2, 3, 13],
    });
    const res = buildRuleDraft(
      baseResult({
        titleTemplate: "{code} Lab {week}",
        kind: "lab",
        schedule: { type: "relativeToClass", lessonType: "Laboratory", offsetDays: 1 },
      }),
      { modules: MODULES, slots: [sundayLab], semester: SEM },
    );
    expect(draftOf(res)).toMatchObject({
      days: [1],
      weeks: [2, 3, 4],
      dueTime: "23:59",
      classSlotId: "slot-sun",
    });
  });

  it("handles two slots with different shifts: no week shift, both days, warning", () => {
    const monday = makeSlot({
      id: "slot-mon",
      lessonType: "Lecture",
      day: 1,
      start: "10:00",
      end: "12:00",
      weeks: [1, 2, 3, 4, 5, 6, 7, 8],
    });
    const tuesday = makeSlot({
      id: "slot-tue",
      lessonType: "Lecture",
      day: 2,
      start: "14:00",
      end: "16:00",
      weeks: [1, 2, 3, 4, 5, 6, 7, 8],
    });
    const res = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Lecture", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [monday, tuesday], semester: SEM },
    );
    expect(draftOf(res)).toMatchObject({
      days: [1, 7],
      weeks: [1, 2, 3, 4, 5, 6, 7, 8],
      dueTime: "23:59",
      classSlotId: null,
    });
    if ("error" in res) throw new Error(res.error);
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain("not shifted");
  });

  it("defaults dueTime to the earliest matching slot start when offsetDays is 0", () => {
    const t1 = makeSlot({
      id: "slot-t1",
      lessonType: "Tutorial",
      day: 2,
      start: "14:00",
      end: "15:00",
      weeks: [3, 4, 5],
    });
    const t2 = makeSlot({
      id: "slot-t2",
      lessonType: "Tutorial",
      day: 4,
      start: "09:00",
      end: "10:00",
      weeks: [3, 5, 6],
    });
    const res = buildRuleDraft(
      baseResult({
        kind: "assignment",
        titleTemplate: "{code} Tutorial {week} submission",
        schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: 0 },
      }),
      { modules: MODULES, slots: [t1, t2], semester: SEM },
    );
    expect(draftOf(res)).toEqual({
      moduleId: "mod-cs",
      titleTemplate: "{code} Tutorial {week} submission",
      kind: "assignment",
      priority: 3,
      notes: "",
      weeks: [3, 4, 5, 6],
      days: [2, 4],
      dueTime: "09:00",
      classSlotId: null,
    });
  });

  it("keeps an explicit dueTime and explicit weeks over the slot defaults", () => {
    const slot = makeSlot();
    const res = buildRuleDraft(
      baseResult({
        weeks: [3, 4, 5],
        dueTime: "21:00",
        schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [slot], semester: SEM },
    );
    expect(draftOf(res)).toMatchObject({
      weeks: [3, 4, 5],
      days: [1],
      dueTime: "21:00",
      classSlotId: "slot-1",
    });
  });

  it("errors when there is no matching module", () => {
    const res = buildRuleDraft(
      baseResult({
        moduleCode: null,
        schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [makeSlot()], semester: SEM },
    );
    expect(res).toEqual({ error: "Say which module the classes belong to." });

    const unknown = buildRuleDraft(
      baseResult({
        moduleCode: "CS9999",
        schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [makeSlot()], semester: SEM },
    );
    expect(unknown).toEqual({ error: "Say which module the classes belong to." });
  });

  it("errors when no timetable slots match the lesson type, module or semester", () => {
    const wrongType = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Workshop", offsetDays: 0 },
      }),
      { modules: MODULES, slots: [makeSlot()], semester: SEM },
    );
    expect(wrongType).toEqual({
      error: "No Workshop classes for CS2040S in your timetable.",
    });

    const wrongSemester = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: 0 },
      }),
      { modules: MODULES, slots: [makeSlot({ semesterId: "sem-2" })], semester: SEM },
    );
    expect(wrongSemester).toEqual({
      error: "No Tutorial classes for CS2040S in your timetable.",
    });

    const otherModule = buildRuleDraft(
      baseResult({
        moduleCode: "MA1521",
        schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: 0 },
      }),
      { modules: MODULES, slots: [makeSlot()], semester: SEM },
    );
    expect(otherModule).toEqual({
      error: "No Tutorial classes for MA1521 in your timetable.",
    });
  });

  it("ignores slots of other lesson types for the same module", () => {
    const lecture = makeSlot({ id: "slot-lec", lessonType: "Lecture", day: 1, weeks: [1, 2] });
    const tutorial = makeSlot({
      id: "slot-tut",
      lessonType: "Tutorial",
      day: 2,
      weeks: [3, 4],
    });
    const res = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [lecture, tutorial], semester: SEM },
    );
    expect(draftOf(res)).toMatchObject({
      days: [1],
      weeks: [3, 4],
      classSlotId: "slot-tut",
    });
  });

  it("warns when shifting +1 crosses recess week", () => {
    const friday = makeSlot({ id: "slot-fri", lessonType: "Lecture", day: 5, weeks: [6, 7] });
    const res = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Lecture", offsetDays: 3 },
      }),
      { modules: MODULES, slots: [friday], semester: SEM },
    );
    expect("draft" in res).toBe(true);
    if ("draft" in res) {
      expect(res.warnings).toHaveLength(1);
      expect(res.warnings[0]).toContain("week 6");
    }
  });

  it("errors when shifting leaves no teaching weeks", () => {
    const lecture = makeSlot({ id: "slot-lec", lessonType: "Lecture", day: 1, weeks: [1] });
    const res = buildRuleDraft(
      baseResult({
        schedule: { type: "relativeToClass", lessonType: "Lecture", offsetDays: -1 },
      }),
      { modules: MODULES, slots: [lecture], semester: SEM },
    );
    expect(res).toEqual({ error: "No teaching weeks left for this automation." });
  });
});

describe("buildRuleDraft — title template cleanup", () => {
  it("removes unsupported tokens and collapses spaces, keeping allowed tokens", () => {
    const res = buildRuleDraft(
      baseResult({
        titleTemplate: "  {code}  {bogus} Prep   {module} {week} {date} {day} {n} {Week} ",
        schedule: { type: "days", days: [1] },
      }),
      { modules: MODULES, slots: [], semester: SEM },
    );
    expect(draftOf(res).titleTemplate).toBe("{code} Prep {module} {week} {date} {day} {n}");
  });

  it("errors when the template is blank after cleanup", () => {
    const res = buildRuleDraft(
      baseResult({
        titleTemplate: "{bogus}   {another}",
        schedule: { type: "days", days: [1] },
      }),
      { modules: MODULES, slots: [], semester: SEM },
    );
    expect("error" in res).toBe(true);
  });
});
