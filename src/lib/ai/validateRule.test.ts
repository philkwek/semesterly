import { describe, expect, it } from "vitest";
import { validateRuleAiResult } from "./validateRule";

const CODES = ["CS2040S", "MA1521"];

function baseRaw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

describe("validateRuleAiResult", () => {
  it("returns an error string for non-objects or missing/blank titleTemplate", () => {
    for (const raw of [null, undefined, "hi", 42, [], {}]) {
      expect(typeof validateRuleAiResult(raw, CODES)).toBe("string");
    }
    expect(typeof validateRuleAiResult(baseRaw({ titleTemplate: "   " }), CODES)).toBe("string");
    expect(typeof validateRuleAiResult(baseRaw({ titleTemplate: 42 }), CODES)).toBe("string");
  });

  it("trims and caps the titleTemplate at 120 characters", () => {
    const trimmed = validateRuleAiResult(baseRaw({ titleTemplate: "  {code} Prep  " }), CODES);
    expect(trimmed).toMatchObject({ titleTemplate: "{code} Prep" });

    const long = validateRuleAiResult(baseRaw({ titleTemplate: "a".repeat(200) }), CODES);
    expect(typeof long).not.toBe("string");
    if (typeof long !== "string") {
      expect(long.titleTemplate).toHaveLength(120);
      expect(long.titleTemplate).toBe("a".repeat(120));
    }
  });

  it("maps module codes case-insensitively to the canonical code, else null", () => {
    expect(validateRuleAiResult(baseRaw({ moduleCode: "cs2040s" }), CODES)).toMatchObject({
      moduleCode: "CS2040S",
    });
    expect(validateRuleAiResult(baseRaw({ moduleCode: " ma1521 " }), CODES)).toMatchObject({
      moduleCode: "MA1521",
    });
    expect(validateRuleAiResult(baseRaw({ moduleCode: "CS9999" }), CODES)).toMatchObject({
      moduleCode: null,
    });
    expect(validateRuleAiResult(baseRaw({ moduleCode: null }), CODES)).toMatchObject({
      moduleCode: null,
    });
    expect(validateRuleAiResult(baseRaw({ moduleCode: 7 }), CODES)).toMatchObject({
      moduleCode: null,
    });
    expect(validateRuleAiResult(baseRaw({ moduleCode: "cs2040" }), CODES)).toMatchObject({
      moduleCode: null,
    });
  });

  it("coerces kind case-insensitively and falls back to todo", () => {
    expect(validateRuleAiResult(baseRaw({ kind: "lab" }), CODES)).toMatchObject({ kind: "lab" });
    expect(validateRuleAiResult(baseRaw({ kind: " ASSIGNMENT " }), CODES)).toMatchObject({
      kind: "assignment",
    });
    expect(validateRuleAiResult(baseRaw({ kind: "project" }), CODES)).toMatchObject({
      kind: "todo",
    });
    expect(validateRuleAiResult(baseRaw({ kind: undefined }), CODES)).toMatchObject({
      kind: "todo",
    });
  });

  it("accepts priorities 1-4 and defaults everything else to 3", () => {
    for (const priority of [1, 2, 3, 4]) {
      expect(validateRuleAiResult(baseRaw({ priority }), CODES)).toMatchObject({ priority });
    }
    expect(validateRuleAiResult(baseRaw({ priority: "2" }), CODES)).toMatchObject({ priority: 2 });
    for (const priority of [0, 5, 2.5, -1, "high", null, undefined]) {
      expect(validateRuleAiResult(baseRaw({ priority }), CODES)).toMatchObject({ priority: 3 });
    }
  });

  it("cleans notes, capping at 500 characters and defaulting to empty", () => {
    expect(validateRuleAiResult(baseRaw({ notes: "  Bring laptop  " }), CODES)).toMatchObject({
      notes: "Bring laptop",
    });
    const long = validateRuleAiResult(baseRaw({ notes: "n".repeat(600) }), CODES);
    expect(typeof long).not.toBe("string");
    if (typeof long !== "string") expect(long.notes).toHaveLength(500);
    for (const notes of [null, undefined, 42, {}, []]) {
      expect(validateRuleAiResult(baseRaw({ notes }), CODES)).toMatchObject({ notes: "" });
    }
  });

  it("normalises weeks to sorted unique integers in 1..30, or null", () => {
    expect(validateRuleAiResult(baseRaw({ weeks: [3, 1, 2, 2] }), CODES)).toMatchObject({
      weeks: [1, 2, 3],
    });
    expect(validateRuleAiResult(baseRaw({ weeks: ["4", 2] }), CODES)).toMatchObject({
      weeks: [2, 4],
    });
    expect(
      validateRuleAiResult(baseRaw({ weeks: [0, 1, 13, 30, 31, 1.5, "x", null] }), CODES),
    ).toMatchObject({ weeks: [1, 13, 30] });
    for (const weeks of [[], [0, 31, 2.5], null, undefined, "1-13", 5]) {
      expect(validateRuleAiResult(baseRaw({ weeks }), CODES)).toMatchObject({ weeks: null });
    }
  });

  it("normalises dueTime to valid HH:mm or null", () => {
    expect(validateRuleAiResult(baseRaw({ dueTime: " 20:00 " }), CODES)).toMatchObject({
      dueTime: "20:00",
    });
    expect(validateRuleAiResult(baseRaw({ dueTime: "00:00" }), CODES)).toMatchObject({
      dueTime: "00:00",
    });
    for (const dueTime of ["24:00", "9:00", "6pm", "23:60", null, undefined, 2000]) {
      expect(validateRuleAiResult(baseRaw({ dueTime }), CODES)).toMatchObject({ dueTime: null });
    }
  });

  it("validates the days schedule variant", () => {
    expect(
      validateRuleAiResult(baseRaw({ schedule: { type: "days", days: [3, 1, 3] } }), CODES),
    ).toMatchObject({ schedule: { type: "days", days: [1, 3] } });
    expect(
      validateRuleAiResult(baseRaw({ schedule: { type: "days", days: ["7", 2] } }), CODES),
    ).toMatchObject({ schedule: { type: "days", days: [2, 7] } });

    for (const schedule of [
      undefined,
      null,
      "days",
      {},
      { type: "days" },
      { type: "days", days: [] },
      { type: "days", days: "2" },
      { type: "days", days: [0, 8, "x"] },
      { type: "weekly", days: [1] },
    ]) {
      expect(typeof validateRuleAiResult(baseRaw({ schedule }), CODES)).toBe("string");
    }
  });

  it("accepts relativeToClass with canonical lesson types and aliases", () => {
    const cases: [string, string][] = [
      ["Lecture", "Lecture"],
      ["lecture", "Lecture"],
      ["lec", "Lecture"],
      [" TUT ", "Tutorial"],
      ["tutorial", "Tutorial"],
      ["lab", "Laboratory"],
      ["laboratory", "Laboratory"],
      ["rec", "Recitation"],
      ["recitation", "Recitation"],
      ["sectional", "Sectional Teaching"],
      ["Sectional Teaching", "Sectional Teaching"],
      ["seminar", "Seminar-Style Module Class"],
      ["seminar-style module class", "Seminar-Style Module Class"],
      ["Seminar Style Module Class", "Seminar-Style Module Class"],
      ["workshop", "Workshop"],
    ];
    for (const [input, expected] of cases) {
      expect(
        validateRuleAiResult(
          baseRaw({
            schedule: { type: "relativeToClass", lessonType: input, offsetDays: -1 },
          }),
          CODES,
        ),
      ).toMatchObject({
        schedule: { type: "relativeToClass", lessonType: expected, offsetDays: -1 },
      });
    }
  });

  it("coerces offsetDays integer strings in -6..6 and rejects bad offsets or lesson types", () => {
    for (const offsetDays of [-6, -1, 0, 1, 6]) {
      expect(
        validateRuleAiResult(
          baseRaw({
            schedule: { type: "relativeToClass", lessonType: "tut", offsetDays },
          }),
          CODES,
        ),
      ).toMatchObject({ schedule: { offsetDays } });
    }
    expect(
      validateRuleAiResult(
        baseRaw({
          schedule: { type: "relativeToClass", lessonType: "tut", offsetDays: "-1" },
        }),
        CODES,
      ),
    ).toMatchObject({ schedule: { offsetDays: -1 } });

    for (const schedule of [
      { type: "relativeToClass", lessonType: "tut", offsetDays: -7 },
      { type: "relativeToClass", lessonType: "tut", offsetDays: 7 },
      { type: "relativeToClass", lessonType: "tut", offsetDays: 1.5 },
      { type: "relativeToClass", lessonType: "tut" },
      { type: "relativeToClass", lessonType: "tutorials", offsetDays: 0 },
      { type: "relativeToClass", lessonType: 3, offsetDays: 0 },
      { type: "relativeToClass", offsetDays: 0 },
      { type: "relativeToClass", lessonType: "toString", offsetDays: 0 },
      { type: "relativeToClass", lessonType: "constructor", offsetDays: 0 },
    ]) {
      expect(typeof validateRuleAiResult(baseRaw({ schedule }), CODES)).toBe("string");
    }
  });

  it("returns the full coerced result for a valid reply", () => {
    expect(
      validateRuleAiResult(
        {
          moduleCode: "cs2040s",
          titleTemplate: "  {code} Tutorial {week} prep ",
          kind: "Tutorial",
          priority: 2,
          notes: " Bring questions ",
          weeks: [13, 3, 4, 3],
          dueTime: "21:00",
          schedule: { type: "relativeToClass", lessonType: "tut", offsetDays: -1 },
          extra: "ignored",
        },
        CODES,
      ),
    ).toEqual({
      moduleCode: "CS2040S",
      titleTemplate: "{code} Tutorial {week} prep",
      kind: "tutorial",
      priority: 2,
      notes: "Bring questions",
      weeks: [3, 4, 13],
      dueTime: "21:00",
      schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: -1 },
    });
  });
});
