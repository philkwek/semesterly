import { describe, expect, it } from "vitest";
import type { AiSemesterContext, QuickAddAiResult } from "@/lib/ai/contract";
import { toAiSemesterContext } from "@/lib/ai/dateRef";
import { aiResultToQuickAdd, shouldOfferAi, toAiRequestModules } from "@/lib/ai/quickaddAi";
import { combineDateTime } from "@/lib/dates";
import type { QuickAddResult } from "@/lib/quickadd";
import type { Module, Semester } from "@/lib/types";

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

function makeModule(id: string, code: string, archived = false): Module {
  return {
    id,
    semesterId: "sem-1",
    code,
    name: `${code} module`,
    color: "blue",
    archived,
    createdAt: "2026-12-01T00:00:00+08:00",
  };
}

const modules: Module[] = [
  makeModule("mod-cs2040s", "CS2040S"),
  makeModule("mod-ma1521", "MA1521"),
  makeModule("mod-old", "CS1010", true),
];

const parsedNoDue: QuickAddResult = {
  title: "Submit reflection",
  moduleId: null,
  kind: "todo",
  due: null,
  allDay: false,
  priority: 3,
};

const parsedWithDue: QuickAddResult = {
  ...parsedNoDue,
  due: "2027-01-15T23:59:00+08:00",
};

// Friday 15 Jan 2027, 14:00 local (SGT).
const NOW = new Date(2027, 0, 15, 14, 0);

const at = (date: string, time = "23:59") => combineDateTime(date, time);

function makeResult(overrides: Partial<QuickAddAiResult> = {}): QuickAddAiResult {
  return {
    title: "Problem Set 3",
    moduleCode: "CS2040S",
    kind: "assignment",
    priority: 2,
    date: { type: "teachingWeek", week: 3, day: 5, time: "23:59" },
    ...overrides,
  };
}

describe("shouldOfferAi", () => {
  it("offers AI for a long, undated line with a date cue", () => {
    expect(shouldOfferAi("revise after recess", parsedNoDue)).toBe(true);
  });

  it("rejects short text even when it has a cue", () => {
    expect(shouldOfferAi("tmr", parsedNoDue)).toBe(false);
    expect(shouldOfferAi("  tmr  ", parsedNoDue)).toBe(false);
    expect(shouldOfferAi("  by fr ", parsedNoDue)).toBe(false);
  });

  it("rejects text without any date cue", () => {
    expect(shouldOfferAi("Read chapter 4 notes", parsedNoDue)).toBe(false);
    expect(shouldOfferAi("Prepare slides for presentation", parsedNoDue)).toBe(false);
  });

  it("rejects text that already has a parsed due date", () => {
    expect(shouldOfferAi("submit assignment next week", parsedWithDue)).toBe(false);
  });

  it("requires at least 6 trimmed characters", () => {
    expect(shouldOfferAi("  due 1 ", parsedNoDue)).toBe(false);
    expect(shouldOfferAi("  due 12 ", parsedNoDue)).toBe(true);
  });

  it("matches keyword cues case-insensitively", () => {
    const lines = [
      "plan week 3",
      "wk 4 problem",
      "recess catchup plan",
      "reading list",
      "exam revision",
      "finish after class",
      "before lecture prep",
      "next meeting notes",
      "this module quiz",
      "tmr morning run",
      "tomorrow morning run",
      "tonight study session",
      "eod report",
      "eow summary",
      "end of term project",
      "submit by friday",
      "due soon",
      "DUE SOON",
      "End Of Semester",
    ];
    for (const line of lines) {
      expect(shouldOfferAi(line, parsedNoDue), line).toBe(true);
    }
  });

  it("matches weekday names and short forms", () => {
    const lines = [
      "monday standup",
      "tuesday review",
      "tues review",
      "wednesday review",
      "weds review",
      "thursday review",
      "thurs review",
      "thur review",
      "friday review",
      "saturday review",
      "sunday review",
      "mon review",
      "tue review",
      "wed review",
      "thu review",
      "fri review",
      "sat review",
      "sun review",
    ];
    for (const line of lines) {
      expect(shouldOfferAi(line, parsedNoDue), line).toBe(true);
    }
  });

  it("matches month names and short forms", () => {
    const lines = [
      "plan january review",
      "plan february review",
      "plan march review",
      "plan april review",
      "plan may review",
      "plan june review",
      "plan july review",
      "plan august review",
      "plan september review",
      "plan october review",
      "plan november review",
      "plan december review",
      "plan sept review",
      "plan jan review",
      "plan feb review",
      "plan mar review",
      "plan apr review",
      "plan jun review",
      "plan jul review",
      "plan aug review",
      "plan sep review",
      "plan oct review",
      "plan nov review",
      "plan dec review",
    ];
    for (const line of lines) {
      expect(shouldOfferAi(line, parsedNoDue), line).toBe(true);
    }
  });

  it("matches ordinal numbers and slash dates", () => {
    const lines = [
      "submit 3rd essay",
      "submit 21st essay",
      "submit 2nd essay",
      "submit 15th essay",
      "submit 3/2 essay",
      "submit 15/12 essay",
    ];
    for (const line of lines) {
      expect(shouldOfferAi(line, parsedNoDue), line).toBe(true);
    }
  });

  it("does not match cue fragments inside unrelated words", () => {
    expect(shouldOfferAi("standby call now", parsedNoDue)).toBe(false);
    expect(shouldOfferAi("subtle wording here", parsedNoDue)).toBe(false);
  });
});

describe("toAiRequestModules", () => {
  it("keeps non-archived modules and sends only code and name", () => {
    expect(toAiRequestModules(modules)).toEqual([
      { code: "CS2040S", name: "CS2040S module" },
      { code: "MA1521", name: "MA1521 module" },
    ]);
  });

  it("returns an empty list when all modules are archived", () => {
    expect(toAiRequestModules([makeModule("mod-a", "CS1010", true)])).toEqual([]);
  });
});

describe("aiResultToQuickAdd", () => {
  it("matches the module code case-insensitively and resolves the date", () => {
    const result = makeResult({ moduleCode: "cs2040s" });
    expect(aiResultToQuickAdd(result, { modules, semester: nus, now: NOW })).toEqual({
      title: "Problem Set 3",
      moduleId: "mod-cs2040s",
      kind: "assignment",
      due: at("2027-01-29", "23:59"),
      allDay: false,
      priority: 2,
    });
  });

  it("returns a null moduleId for null, unknown or archived codes", () => {
    const ctx = { modules, semester: nus, now: NOW };
    expect(aiResultToQuickAdd(makeResult({ moduleCode: null }), ctx).moduleId).toBeNull();
    expect(aiResultToQuickAdd(makeResult({ moduleCode: "NOPE1000" }), ctx).moduleId).toBeNull();
    expect(aiResultToQuickAdd(makeResult({ moduleCode: "CS1010" }), ctx).moduleId).toBeNull();
  });

  it("resolves teacher-week dates without a time as all-day", () => {
    const result = makeResult({ date: { type: "teachingWeek", week: 6, day: 5 } });
    const mapped = aiResultToQuickAdd(result, { modules, semester: nus, now: NOW });
    expect(mapped.due).toBe(at("2027-02-19"));
    expect(mapped.allDay).toBe(true);
  });

  it("resolves special recess, reading and exam dates", () => {
    const ctx = { modules, semester: nus, now: NOW };
    const recess = aiResultToQuickAdd(
      makeResult({ date: { type: "special", period: "recess", day: 4 } }),
      ctx,
    );
    expect(recess.due).toBe(at("2027-02-25"));
    expect(recess.allDay).toBe(true);

    const reading = aiResultToQuickAdd(
      makeResult({ date: { type: "special", period: "reading" } }),
      ctx,
    );
    expect(reading.due).toBe(at("2027-04-19"));

    const exam = aiResultToQuickAdd(
      makeResult({
        kind: "exam",
        date: { type: "special", period: "exam", weekOffset: 1, day: 3, time: "09:00" },
      }),
      ctx,
    );
    expect(exam.due).toBe(at("2027-05-05", "09:00"));
    expect(exam.allDay).toBe(false);
    expect(exam.kind).toBe("exam");
  });

  it("resolves relative dates against now", () => {
    const mapped = aiResultToQuickAdd(
      makeResult({ date: { type: "relative", days: 1 } }),
      { modules, semester: nus, now: NOW },
    );
    expect(mapped.due).toBe(at("2027-01-16"));
    expect(mapped.allDay).toBe(true);
  });

  it("returns a null due for unknown dates and for week refs without a semester", () => {
    const unknown = aiResultToQuickAdd(makeResult({ date: { type: "unknown" } }), {
      modules,
      semester: nus,
      now: NOW,
    });
    expect(unknown.due).toBeNull();
    expect(unknown.allDay).toBe(false);

    const noSem = aiResultToQuickAdd(makeResult(), { modules, semester: null, now: NOW });
    expect(noSem.due).toBeNull();
    expect(noSem.allDay).toBe(false);

    const absolute = aiResultToQuickAdd(
      makeResult({ date: { type: "absolute", date: "2027-02-01", time: "10:00" } }),
      { modules, semester: null, now: NOW },
    );
    expect(absolute.due).toBe(at("2027-02-01", "10:00"));
    expect(absolute.allDay).toBe(false);
  });

  it("passes title, kind and priority through unchanged", () => {
    const mapped = aiResultToQuickAdd(
      makeResult({
        title: "Lab 2 report",
        kind: "lab",
        priority: 1,
        date: { type: "unknown" },
      }),
      { modules, semester: nus, now: NOW },
    );
    expect(mapped.title).toBe("Lab 2 report");
    expect(mapped.kind).toBe("lab");
    expect(mapped.priority).toBe(1);
  });
});

describe("shouldOfferAi with academic cues", () => {
  const parsedWithDue = {
    title: "lab",
    moduleId: null,
    kind: "lab" as const,
    due: "2027-01-14T23:59:00+08:00",
    allDay: true,
    priority: 3 as const,
  };
  it("offers AI when the parser found a date but the text names recess week", () => {
    expect(shouldOfferAi("cs2040s lab the thursday after recess week", parsedWithDue)).toBe(true);
  });
  it("offers AI for teaching-week references even with a parsed date", () => {
    expect(shouldOfferAi("ma1521 tutorial week 7 fri", parsedWithDue)).toBe(true);
  });
  it("does not offer AI for a plain weekday the parser already handled", () => {
    expect(shouldOfferAi("cs2040s lab due friday", parsedWithDue)).toBe(false);
  });
});
