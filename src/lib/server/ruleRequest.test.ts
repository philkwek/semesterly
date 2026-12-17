import { describe, expect, it } from "vitest";
import type { AiSemesterContext, RuleClassSlotContext } from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import { parseRuleRequest } from "./ruleRequest";

const SEM: AiSemesterContext = {
  name: "AY26/27 Sem 2",
  school: "NUS",
  startDate: "2027-01-11",
  teachingWeeks: 13,
  recessAfterWeek: 6,
  hasReadingWeek: true,
  examWeeks: 2,
};

const SLOT: RuleClassSlotContext = {
  moduleCode: "CS2040S",
  lessonType: "Tutorial",
  day: 2,
  start: "10:00",
  end: "11:00",
  weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
};

describe("parseRuleRequest", () => {
  function validRaw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      text: "prep for CS2040S tutorials the night before",
      modules: [{ code: "CS2040S", name: "Data Structures and Algorithms" }],
      classSlots: [SLOT],
      semester: SEM,
      ...overrides,
    };
  }

  it("parses a full request and trims text/modules/slots", () => {
    const result = parseRuleRequest(
      validRaw({
        text: "  prep for tutorials  ",
        modules: [{ code: " CS2040S ", name: " Data Structures " }],
        classSlots: [
          {
            moduleCode: " CS2040S ",
            lessonType: " Tutorial ",
            day: 2,
            start: " 10:00 ",
            end: " 11:00 ",
            weeks: [3, 4],
          },
        ],
        semester: { ...SEM, name: " AY26/27 Sem 2 " },
      }),
    );
    expect(result).toEqual({
      value: {
        text: "prep for tutorials",
        modules: [{ code: "CS2040S", name: "Data Structures" }],
        classSlots: [
          {
            moduleCode: "CS2040S",
            lessonType: "Tutorial",
            day: 2,
            start: "10:00",
            end: "11:00",
            weeks: [3, 4],
          },
        ],
        semester: SEM,
      },
    });
  });

  it("rejects non-object bodies", () => {
    for (const raw of [null, undefined, "rule", 42, []]) {
      const result = parseRuleRequest(raw);
      expect("error" in result && result.error).toBe("invalid_input");
    }
  });

  it("rejects missing, non-string or blank text", () => {
    for (const text of [undefined, null, 42, "", "   "]) {
      const result = parseRuleRequest(validRaw({ text }));
      expect("error" in result && result.error).toBe("invalid_input");
    }
  });

  it("accepts text at the limit and rejects one character over as too_large", () => {
    const atLimit = parseRuleRequest(validRaw({ text: "a".repeat(AI_LIMITS.ruleMaxChars) }));
    expect("value" in atLimit).toBe(true);

    const over = parseRuleRequest(validRaw({ text: "a".repeat(AI_LIMITS.ruleMaxChars + 1) }));
    expect(over).toMatchObject({ error: "too_large" });
  });

  it("requires a valid semester", () => {
    for (const semester of [
      undefined,
      null,
      {},
      { ...SEM, startDate: "bad" },
      { ...SEM, school: "MIT" },
      { ...SEM, teachingWeeks: 0 },
    ]) {
      const result = parseRuleRequest(validRaw({ semester }));
      expect("error" in result && result.error).toBe("invalid_input");
    }
  });

  it("treats a missing or non-array modules field as empty", () => {
    for (const modules of [undefined, null, "CS2040S", {}]) {
      const result = parseRuleRequest(validRaw({ modules }));
      expect("value" in result && result.value.modules).toEqual([]);
    }
  });

  it("drops malformed module entries and keeps empty names", () => {
    const result = parseRuleRequest(
      validRaw({
        modules: [
          null,
          "CS2040S",
          { code: "CS2040S" },
          { code: "   ", name: "Blank Code" },
          { code: 123, name: "Numeric Code" },
          { code: "CS2040S", name: 456 },
          { code: "MA1521", name: "" },
          { code: "ST2334", name: "Probability" },
        ],
      }),
    );
    expect("value" in result && result.value.modules).toEqual([
      { code: "MA1521", name: "" },
      { code: "ST2334", name: "Probability" },
    ]);
  });

  it("caps the module list at 60 entries", () => {
    const modules = Array.from({ length: 80 }, (_, i) => ({ code: `M${i}`, name: `Module ${i}` }));
    const result = parseRuleRequest(validRaw({ modules }));
    expect("value" in result && result.value.modules).toHaveLength(60);
    expect("value" in result && result.value.modules[59].code).toBe("M59");
  });

  it("treats a missing or non-array classSlots field as empty", () => {
    for (const classSlots of [undefined, null, "slots", {}]) {
      const result = parseRuleRequest(validRaw({ classSlots }));
      expect("value" in result && result.value.classSlots).toEqual([]);
    }
  });

  it("drops invalid class slots and keeps valid ones", () => {
    const result = parseRuleRequest(
      validRaw({
        classSlots: [
          null,
          "slot",
          { ...SLOT, moduleCode: 123 },
          { ...SLOT, moduleCode: "   " },
          { ...SLOT, lessonType: "tutorial" },
          { ...SLOT, lessonType: "Unknown" },
          { ...SLOT, day: 0 },
          { ...SLOT, day: 8 },
          { ...SLOT, day: 1.5 },
          { ...SLOT, day: "2" },
          { ...SLOT, start: "24:00" },
          { ...SLOT, start: "9:00" },
          { ...SLOT, end: "6pm" },
          { ...SLOT, weeks: "3-13" },
          { ...SLOT, weeks: [3, 4.5] },
          { ...SLOT, weeks: [3, "4"] },
          { ...SLOT, weeks: [0, 31] },
          { ...SLOT, week: [1] },
          { ...SLOT, moduleCode: "MA1521", lessonType: "Laboratory", day: 5, weeks: [] },
        ],
      }),
    );
    expect("value" in result && result.value.classSlots).toEqual([
      SLOT,
      {
        moduleCode: "MA1521",
        lessonType: "Laboratory",
        day: 5,
        start: "10:00",
        end: "11:00",
        weeks: [],
      },
    ]);
  });

  it("accepts every LessonType value", () => {
    const lessonTypes = [
      "Lecture",
      "Tutorial",
      "Laboratory",
      "Recitation",
      "Sectional Teaching",
      "Seminar-Style Module Class",
      "Workshop",
      "Other",
    ];
    const classSlots = lessonTypes.map((lessonType) => ({ ...SLOT, lessonType }));
    const result = parseRuleRequest(validRaw({ classSlots }));
    expect("value" in result && result.value.classSlots.map((s) => s.lessonType)).toEqual(
      lessonTypes,
    );
  });

  it("caps the class slot list at 100 entries", () => {
    const classSlots = Array.from({ length: 120 }, () => ({ ...SLOT }));
    const result = parseRuleRequest(validRaw({ classSlots }));
    expect("value" in result && result.value.classSlots).toHaveLength(100);
  });
});
