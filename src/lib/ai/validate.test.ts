import { describe, expect, it } from "vitest";
import {
  validateDateRef,
  validateOutlineResponse,
  validateQuickAddAiResult,
  validateTranscription,
} from "./validate";

describe("validateDateRef", () => {
  it("accepts a valid absolute date with and without time", () => {
    expect(validateDateRef({ type: "absolute", date: "2027-02-14" })).toEqual({
      type: "absolute",
      date: "2027-02-14",
    });
    expect(validateDateRef({ type: "absolute", date: "2027-02-14", time: "18:00" })).toEqual({
      type: "absolute",
      date: "2027-02-14",
      time: "18:00",
    });
  });

  it("rejects impossible or malformed absolute dates", () => {
    expect(validateDateRef({ type: "absolute", date: "2027-02-30" })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "absolute", date: "2027-13-01" })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "absolute", date: "14/02/2027" })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "absolute", date: 20270214 })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "absolute" })).toEqual({ type: "unknown" });
  });

  it("accepts a leap day and rejects a fake one", () => {
    expect(validateDateRef({ type: "absolute", date: "2028-02-29" })).toEqual({
      type: "absolute",
      date: "2028-02-29",
    });
    expect(validateDateRef({ type: "absolute", date: "2027-02-29" })).toEqual({ type: "unknown" });
  });

  it("drops a malformed time instead of rejecting the date", () => {
    expect(validateDateRef({ type: "absolute", date: "2027-02-14", time: "24:00" })).toEqual({
      type: "absolute",
      date: "2027-02-14",
    });
    expect(validateDateRef({ type: "absolute", date: "2027-02-14", time: "9:00" })).toEqual({
      type: "absolute",
      date: "2027-02-14",
    });
    expect(validateDateRef({ type: "absolute", date: "2027-02-14", time: "6pm" })).toEqual({
      type: "absolute",
      date: "2027-02-14",
    });
  });

  it("coerces a clean time string with whitespace", () => {
    expect(validateDateRef({ type: "absolute", date: "2027-02-14", time: " 23:59 " })).toEqual({
      type: "absolute",
      date: "2027-02-14",
      time: "23:59",
    });
  });

  it("accepts teachingWeek refs and coerces numeric strings", () => {
    expect(validateDateRef({ type: "teachingWeek", week: 7, day: 5, time: "23:59" })).toEqual({
      type: "teachingWeek",
      week: 7,
      day: 5,
      time: "23:59",
    });
    expect(validateDateRef({ type: "teachingWeek", week: "7", day: "5" })).toEqual({
      type: "teachingWeek",
      week: 7,
      day: 5,
    });
  });

  it("rejects hopeless teachingWeek refs", () => {
    expect(validateDateRef({ type: "teachingWeek", week: 0, day: 1 })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "teachingWeek", week: 7, day: 8 })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "teachingWeek", week: 7, day: 0 })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "teachingWeek", week: 7.5, day: 5 })).toEqual({
      type: "unknown",
    });
    expect(validateDateRef({ type: "teachingWeek", week: 7 })).toEqual({ type: "unknown" });
  });

  it("validates special period refs and keeps optional fields only when valid", () => {
    expect(
      validateDateRef({ type: "special", period: "recess", weekOffset: 1, day: 4 }),
    ).toEqual({ type: "special", period: "recess", weekOffset: 1, day: 4 });
    expect(validateDateRef({ type: "special", period: "exam" })).toEqual({
      type: "special",
      period: "exam",
    });
    expect(
      validateDateRef({ type: "special", period: "reading", weekOffset: 0, day: 1, time: "09:00" }),
    ).toEqual({
      type: "special",
      period: "reading",
      weekOffset: 0,
      day: 1,
      time: "09:00",
    });
  });

  it("rejects special refs with a bad period, offset or day", () => {
    expect(validateDateRef({ type: "special", period: "holiday" })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "special", period: "recess", weekOffset: 1.5 })).toEqual({
      type: "unknown",
    });
    expect(validateDateRef({ type: "special", period: "recess", weekOffset: -1 })).toEqual({
      type: "unknown",
    });
    expect(validateDateRef({ type: "special", period: "recess", day: 9 })).toEqual({
      type: "unknown",
    });
  });

  it("accepts relative refs with negative or zero days", () => {
    expect(validateDateRef({ type: "relative", days: 1 })).toEqual({
      type: "relative",
      days: 1,
    });
    expect(validateDateRef({ type: "relative", days: "3", time: "08:30" })).toEqual({
      type: "relative",
      days: 3,
      time: "08:30",
    });
    expect(validateDateRef({ type: "relative", days: 0 })).toEqual({ type: "relative", days: 0 });
    expect(validateDateRef({ type: "relative", days: -1 })).toEqual({
      type: "relative",
      days: -1,
    });
  });

  it("rejects malformed relative refs", () => {
    expect(validateDateRef({ type: "relative" })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "relative", days: "soon" })).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "relative", days: 2.5 })).toEqual({ type: "unknown" });
  });

  it("falls back to unknown for anything else", () => {
    expect(validateDateRef(null)).toEqual({ type: "unknown" });
    expect(validateDateRef(undefined)).toEqual({ type: "unknown" });
    expect(validateDateRef("2027-02-14")).toEqual({ type: "unknown" });
    expect(validateDateRef([1, 2])).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "bogus" })).toEqual({ type: "unknown" });
    expect(validateDateRef({})).toEqual({ type: "unknown" });
    expect(validateDateRef({ type: "unknown" })).toEqual({ type: "unknown" });
  });
});

describe("validateQuickAddAiResult", () => {
  const codes = ["CS2040S", "MA1521"];

  it("returns an error string for non-objects or missing/blank titles", () => {
    expect(typeof validateQuickAddAiResult(null, codes)).toBe("string");
    expect(typeof validateQuickAddAiResult("hi", codes)).toBe("string");
    expect(typeof validateQuickAddAiResult([], codes)).toBe("string");
    expect(typeof validateQuickAddAiResult({}, codes)).toBe("string");
    expect(typeof validateQuickAddAiResult({ title: "   " }, codes)).toBe("string");
    expect(typeof validateQuickAddAiResult({ title: 42 }, codes)).toBe("string");
  });

  it("trims and caps the title at 200 characters", () => {
    const result = validateQuickAddAiResult({ title: "  PS3  " }, codes);
    expect(result).toMatchObject({ title: "PS3" });
    const long = validateQuickAddAiResult({ title: "a".repeat(250) }, codes);
    expect(typeof long).not.toBe("string");
    if (typeof long !== "string") expect(long.title).toHaveLength(200);
  });

  it("maps module codes case-insensitively to the canonical code, else null", () => {
    expect(validateQuickAddAiResult({ title: "x", moduleCode: "cs2040s" }, codes)).toMatchObject({
      moduleCode: "CS2040S",
    });
    expect(validateQuickAddAiResult({ title: "x", moduleCode: " ma1521 " }, codes)).toMatchObject({
      moduleCode: "MA1521",
    });
    expect(validateQuickAddAiResult({ title: "x", moduleCode: "CS9999" }, codes)).toMatchObject({
      moduleCode: null,
    });
    expect(validateQuickAddAiResult({ title: "x", moduleCode: "CS2040" }, codes)).toMatchObject({
      moduleCode: null,
    });
    expect(validateQuickAddAiResult({ title: "x" }, codes)).toMatchObject({ moduleCode: null });
    expect(validateQuickAddAiResult({ title: "x", moduleCode: 7 }, codes)).toMatchObject({
      moduleCode: null,
    });
  });

  it("validates kind and falls back to todo", () => {
    expect(validateQuickAddAiResult({ title: "x", kind: "quiz" }, codes)).toMatchObject({
      kind: "quiz",
    });
    expect(validateQuickAddAiResult({ title: "x", kind: " EXAM " }, codes)).toMatchObject({
      kind: "exam",
    });
    expect(validateQuickAddAiResult({ title: "x", kind: "homework" }, codes)).toMatchObject({
      kind: "todo",
    });
    expect(validateQuickAddAiResult({ title: "x" }, codes)).toMatchObject({ kind: "todo" });
  });

  it("accepts priorities 1-4 and defaults everything else to 3", () => {
    for (const p of [1, 2, 3, 4]) {
      expect(validateQuickAddAiResult({ title: "x", priority: p }, codes)).toMatchObject({
        priority: p,
      });
    }
    expect(validateQuickAddAiResult({ title: "x", priority: "2" }, codes)).toMatchObject({
      priority: 2,
    });
    for (const p of [0, 5, 2.5, -1, "high", null, undefined]) {
      expect(validateQuickAddAiResult({ title: "x", priority: p }, codes)).toMatchObject({
        priority: 3,
      });
    }
  });

  it("validates the date and falls back to unknown", () => {
    expect(
      validateQuickAddAiResult(
        {
          title: "x",
          date: { type: "teachingWeek", week: 3, day: 2, time: "23:59" },
        },
        codes,
      ),
    ).toMatchObject({ date: { type: "teachingWeek", week: 3, day: 2, time: "23:59" } });
    expect(validateQuickAddAiResult({ title: "x" }, codes)).toMatchObject({
      date: { type: "unknown" },
    });
    expect(
      validateQuickAddAiResult({ title: "x", date: { type: "absolute", date: "nope" } }, codes),
    ).toMatchObject({ date: { type: "unknown" } });
  });
});

describe("validateOutlineResponse", () => {
  it("accepts { items: [...] } and a bare array", () => {
    const fromObject = validateOutlineResponse({
      items: [{ title: "Midterm", kind: "exam" }],
    });
    expect(fromObject).toEqual({
      items: [
        {
          title: "Midterm",
          kind: "exam",
          weightPercent: null,
          date: { type: "unknown" },
          sourceQuote: "",
        },
      ],
    });
    const fromArray = validateOutlineResponse([{ title: "Lab 1", kind: "lab" }]);
    expect(fromArray).toMatchObject({ items: [{ title: "Lab 1", kind: "lab" }] });
  });

  it("returns an error string only when the shape is neither", () => {
    expect(typeof validateOutlineResponse(null)).toBe("string");
    expect(typeof validateOutlineResponse("items")).toBe("string");
    expect(typeof validateOutlineResponse({})).toBe("string");
    expect(typeof validateOutlineResponse({ items: "nope" })).toBe("string");
    expect(typeof validateOutlineResponse({ foo: [] })).toBe("string");
  });

  it("drops non-object items and items without a non-blank title", () => {
    const result = validateOutlineResponse({
      items: [
        null,
        "text",
        { title: "" },
        { title: "   " },
        { title: 3 },
        { kind: "quiz" },
        { title: "  Assignment 1  " },
      ],
    });
    expect(result).toEqual({
      items: [
        {
          title: "Assignment 1",
          kind: "todo",
          weightPercent: null,
          date: { type: "unknown" },
          sourceQuote: "",
        },
      ],
    });
  });

  it("coerces kind with todo fallback", () => {
    const result = validateOutlineResponse([
      { title: "a", kind: "PROJECT" },
      { title: "b", kind: "presentation" },
    ]);
    expect(result).toMatchObject({
      items: [
        { title: "a", kind: "todo" },
        { title: "b", kind: "todo" },
      ],
    });
  });

  it("parses weightPercent from numbers and strings within (0, 100]", () => {
    const result = validateOutlineResponse([
      { title: "a", weightPercent: 15 },
      { title: "b", weightPercent: "15" },
      { title: "c", weightPercent: "15%" },
      { title: "d", weightPercent: " 20 % " },
      { title: "e", weightPercent: 100 },
      { title: "f", weightPercent: 0 },
      { title: "g", weightPercent: "0%" },
      { title: "h", weightPercent: 101 },
      { title: "i", weightPercent: -5 },
      { title: "j", weightPercent: "abc" },
      { title: "k", weightPercent: null },
      { title: "l" },
    ]);
    expect(result).toEqual({
      items: [
        { title: "a", kind: "todo", weightPercent: 15, date: { type: "unknown" }, sourceQuote: "" },
        { title: "b", kind: "todo", weightPercent: 15, date: { type: "unknown" }, sourceQuote: "" },
        { title: "c", kind: "todo", weightPercent: 15, date: { type: "unknown" }, sourceQuote: "" },
        { title: "d", kind: "todo", weightPercent: 20, date: { type: "unknown" }, sourceQuote: "" },
        { title: "e", kind: "todo", weightPercent: 100, date: { type: "unknown" }, sourceQuote: "" },
        { title: "f", kind: "todo", weightPercent: null, date: { type: "unknown" }, sourceQuote: "" },
        { title: "g", kind: "todo", weightPercent: null, date: { type: "unknown" }, sourceQuote: "" },
        { title: "h", kind: "todo", weightPercent: null, date: { type: "unknown" }, sourceQuote: "" },
        { title: "i", kind: "todo", weightPercent: null, date: { type: "unknown" }, sourceQuote: "" },
        { title: "j", kind: "todo", weightPercent: null, date: { type: "unknown" }, sourceQuote: "" },
        { title: "k", kind: "todo", weightPercent: null, date: { type: "unknown" }, sourceQuote: "" },
        { title: "l", kind: "todo", weightPercent: null, date: { type: "unknown" }, sourceQuote: "" },
      ],
    });
  });

  it("trims and caps sourceQuote at 200 chars, defaulting to empty", () => {
    const result = validateOutlineResponse([
      { title: "a", sourceQuote: "  Quiz 2 (15%)  " },
      { title: "b", sourceQuote: "q".repeat(300) },
      { title: "c", sourceQuote: 42 },
    ]);
    expect(result).toMatchObject({
      items: [
        { title: "a", sourceQuote: "Quiz 2 (15%)" },
        { title: "b", sourceQuote: "q".repeat(200) },
        { title: "c", sourceQuote: "" },
      ],
    });
  });

  it("validates item dates through validateDateRef", () => {
    const result = validateOutlineResponse([
      {
        title: "a",
        date: { type: "special", period: "recess", weekOffset: 1, day: 4 },
      },
      { title: "b", date: { type: "absolute", date: "2027-02-30" } },
    ]);
    expect(result).toMatchObject({
      items: [
        { title: "a", date: { type: "special", period: "recess", weekOffset: 1, day: 4 } },
        { title: "b", date: { type: "unknown" } },
      ],
    });
  });

  it("caps the result at 60 items", () => {
    const many = Array.from({ length: 75 }, (_, i) => ({ title: `Item ${i + 1}` }));
    const result = validateOutlineResponse({ items: many });
    expect(typeof result).not.toBe("string");
    if (typeof result !== "string") {
      expect(result.items).toHaveLength(60);
      expect(result.items[0].title).toBe("Item 1");
      expect(result.items[59].title).toBe("Item 60");
    }
  });
});

describe("validateTranscription", () => {
  it("trims a plain string", () => {
    expect(validateTranscription("  # Page 1\n\nSome text  \n")).toBe("# Page 1\n\nSome text");
  });

  it("strips a wrapping ```markdown fence", () => {
    expect(validateTranscription("```markdown\n# Page 1\n\n| A | B |\n|---|---|\n```")).toBe(
      "# Page 1\n\n| A | B |\n|---|---|",
    );
  });

  it("strips a bare ``` fence", () => {
    expect(validateTranscription("```\nSome text\n```")).toBe("Some text");
  });

  it("leaves unfenced text alone even if it contains backticks", () => {
    const inner = "Use ```code``` here";
    expect(validateTranscription(inner)).toBe(inner);
    expect(validateTranscription("```markdown\nSome text\n```\ntrailing")).toBe(
      "```markdown\nSome text\n```\ntrailing",
    );
  });

  it("returns an empty string for non-strings", () => {
    expect(validateTranscription(null)).toBe("");
    expect(validateTranscription(undefined)).toBe("");
    expect(validateTranscription({ text: "x" })).toBe("");
  });
});

describe("validateDateRef weekday", () => {
  it("keeps a valid weekday ref with next and time", () => {
    expect(validateDateRef({ type: "weekday", day: 2, next: true, time: "14:00" })).toEqual({
      type: "weekday",
      day: 2,
      next: true,
      time: "14:00",
    });
  });
  it("drops next unless it is true, and rejects bad days", () => {
    expect(validateDateRef({ type: "weekday", day: "5", next: "yes" })).toEqual({ type: "weekday", day: 5 });
    expect(validateDateRef({ type: "weekday", day: 0 })).toEqual({ type: "unknown" });
  });
});

