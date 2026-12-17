import { describe, expect, it } from "vitest";
import { validateBreakdownResponse } from "./validateBreakdown";

describe("validateBreakdownResponse", () => {
  it("accepts a wrapped { steps: [...] } response", () => {
    expect(
      validateBreakdownResponse({
        steps: [
          { title: "Plan the essay", effortShare: 1 },
          { title: "Write the draft", effortShare: 3 },
          { title: "Submit", effortShare: 1 },
        ],
      }),
    ).toEqual({
      steps: [
        { title: "Plan the essay", effortShare: 1 },
        { title: "Write the draft", effortShare: 3 },
        { title: "Submit", effortShare: 1 },
      ],
    });
  });

  it("accepts a bare array of steps", () => {
    expect(
      validateBreakdownResponse([
        { title: "Plan", effortShare: 2 },
        { title: "Submit", effortShare: 1 },
      ]),
    ).toEqual({
      steps: [
        { title: "Plan", effortShare: 2 },
        { title: "Submit", effortShare: 1 },
      ],
    });
  });

  it("trims titles, cuts them to 80 characters and drops blank ones", () => {
    const longTitle = "a".repeat(100);
    const result = validateBreakdownResponse({
      steps: [
        { title: "  Plan  ", effortShare: 1 },
        { title: "   ", effortShare: 1 },
        { title: 42, effortShare: 1 },
        { title: longTitle, effortShare: 2 },
        "not an object",
      ],
    });
    expect(result).toEqual({
      steps: [
        { title: "Plan", effortShare: 1 },
        { title: "a".repeat(80), effortShare: 2 },
      ],
    });
  });

  it("parses numeric-string effort shares and defaults invalid shares to 1", () => {
    const result = validateBreakdownResponse({
      steps: [
        { title: "A", effortShare: "2.5" },
        { title: "B", effortShare: " 4 " },
        { title: "C", effortShare: 0 },
        { title: "D", effortShare: -3 },
        { title: "E", effortShare: "abc" },
        { title: "F", effortShare: "   " },
      ],
    });
    expect(result).toEqual({
      steps: [
        { title: "A", effortShare: 2.5 },
        { title: "B", effortShare: 4 },
        { title: "C", effortShare: 1 },
        { title: "D", effortShare: 1 },
        { title: "E", effortShare: 1 },
        { title: "F", effortShare: 1 },
      ],
    });
  });

  it("defaults missing or non-finite effort shares to 1", () => {
    expect(
      validateBreakdownResponse([
        { title: "A" },
        { title: "B", effortShare: null },
        { title: "C", effortShare: Number.POSITIVE_INFINITY },
        { title: "D", effortShare: Number.NaN },
      ]),
    ).toEqual({
      steps: [
        { title: "A", effortShare: 1 },
        { title: "B", effortShare: 1 },
        { title: "C", effortShare: 1 },
        { title: "D", effortShare: 1 },
      ],
    });
  });

  it("keeps at most 6 valid steps", () => {
    const rawSteps = Array.from({ length: 9 }, (_, i) => ({
      title: `Step ${i + 1}`,
      effortShare: 1,
    }));
    const result = validateBreakdownResponse({ steps: rawSteps });
    expect(typeof result).not.toBe("string");
    const steps = (result as { steps: { title: string }[] }).steps;
    expect(steps).toHaveLength(6);
    expect(steps[5].title).toBe("Step 6");
  });

  it("returns an error string when fewer than 2 valid steps remain", () => {
    expect(validateBreakdownResponse({ steps: [] })).toContain("at least 2");
    expect(
      validateBreakdownResponse({ steps: [{ title: "Only one", effortShare: 1 }] }),
    ).toContain("at least 2");
    expect(
      validateBreakdownResponse({
        steps: [{ title: "  ", effortShare: 1 }, { title: "One", effortShare: 1 }],
      }),
    ).toContain("at least 2");
  });

  it("returns an error string for a badly shaped response", () => {
    expect(typeof validateBreakdownResponse(null)).toBe("string");
    expect(typeof validateBreakdownResponse("steps")).toBe("string");
    expect(typeof validateBreakdownResponse(42)).toBe("string");
    expect(typeof validateBreakdownResponse({ steps: "nope" })).toBe("string");
    expect(typeof validateBreakdownResponse({})).toBe("string");
  });
});
