import { describe, expect, it } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import { parseBreakdownRequest } from "./breakdownRequest";

const VALID = {
  title: "CS2040S Problem Set 3",
  notes: "Implement a balanced BST and write a report.",
  kind: "assignment",
  moduleCode: "CS2040S",
  due: "2027-02-11T23:59:00+08:00",
  now: "2027-01-15T14:03:00+08:00",
};

describe("parseBreakdownRequest", () => {
  it("accepts a valid request and returns only contract fields", () => {
    const result = parseBreakdownRequest({ ...VALID, extra: "ignored" });
    expect(result).toEqual({
      value: {
        title: VALID.title,
        notes: VALID.notes,
        kind: "assignment",
        moduleCode: "CS2040S",
        due: VALID.due,
        now: VALID.now,
        existingSteps: [],
      },
    });
  });

  it("trims title and module code", () => {
    const result = parseBreakdownRequest({
      ...VALID,
      title: "  Essay  ",
      moduleCode: "  CS2040S  ",
    });
    expect(result).toMatchObject({
      value: { title: "Essay", moduleCode: "CS2040S" },
    });
  });

  it("treats missing or blank notes as empty and cuts long notes", () => {
    expect(parseBreakdownRequest({ ...VALID, notes: undefined })).toMatchObject({
      value: { notes: "" },
    });
    expect(parseBreakdownRequest({ ...VALID, notes: null })).toMatchObject({
      value: { notes: "" },
    });
    const longNotes = "n".repeat(AI_LIMITS.breakdownNotesMaxChars + 500);
    const parsed = parseBreakdownRequest({ ...VALID, notes: longNotes });
    expect(parsed).toMatchObject({
      value: { notes: "n".repeat(AI_LIMITS.breakdownNotesMaxChars) },
    });
  });

  it("accepts every task kind and rejects unknown kinds", () => {
    expect(parseBreakdownRequest({ ...VALID, kind: "todo" })).toMatchObject({
      value: { kind: "todo" },
    });
    expect(parseBreakdownRequest({ ...VALID, kind: "essay" })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseBreakdownRequest({ ...VALID, kind: 3 })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("allows a string or null module code and rejects other types", () => {
    expect(parseBreakdownRequest({ ...VALID, moduleCode: null })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseBreakdownRequest({ ...VALID, moduleCode: undefined })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseBreakdownRequest({ ...VALID, moduleCode: "   " })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseBreakdownRequest({ ...VALID, moduleCode: 2040 })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("rejects a missing, blank, non-string or too-long title", () => {
    expect(parseBreakdownRequest({ ...VALID, title: undefined })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseBreakdownRequest({ ...VALID, title: "   " })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseBreakdownRequest({ ...VALID, title: 123 })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseBreakdownRequest({ ...VALID, title: "a".repeat(201) })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseBreakdownRequest({ ...VALID, title: "a".repeat(200) })).toMatchObject({
      value: { title: "a".repeat(200) },
    });
  });

  it("rejects non-string notes", () => {
    expect(parseBreakdownRequest({ ...VALID, notes: 42 })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("requires parseable due and now strings", () => {
    expect(parseBreakdownRequest({ ...VALID, due: "not a date" })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseBreakdownRequest({ ...VALID, due: 12345 })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseBreakdownRequest({ ...VALID, now: "" })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseBreakdownRequest({ ...VALID, now: undefined })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("rejects non-object bodies", () => {
    expect(parseBreakdownRequest(null)).toMatchObject({ error: "invalid_input" });
    expect(parseBreakdownRequest("task")).toMatchObject({ error: "invalid_input" });
    expect(parseBreakdownRequest([])).toMatchObject({ error: "invalid_input" });
  });
});

describe("parseBreakdownRequest existingSteps", () => {
  const base = {
    title: "Essay",
    notes: "",
    kind: "assignment",
    moduleCode: null,
    due: "2027-02-11T23:59:00+08:00",
    now: "2027-01-15T14:03:00+08:00",
  };
  it("defaults to an empty list and keeps trimmed non-blank strings (max 20)", () => {
    const missing = parseBreakdownRequest(base);
    expect("value" in missing && missing.value.existingSteps).toEqual([]);
    const many = parseBreakdownRequest({
      ...base,
      existingSteps: [" Outline ", "", 3, ...Array.from({ length: 30 }, (_, i) => `s${i}`)],
    });
    expect("value" in many && many.value.existingSteps.length).toBe(20);
    expect("value" in many && many.value.existingSteps[0]).toBe("Outline");
  });
});
