import { describe, expect, it } from "vitest";
import type { SummaryAiRequest } from "@/lib/ai/contract";
import { validateSummaryResponse } from "./validateSummary";

const REQ: SummaryAiRequest = {
  items: [
    { id: "item-1", title: "Problem Set 1", description: "Solve all questions." },
    { id: "item-2", title: "Lab 2", description: "Write a report." },
  ],
};

describe("validateSummaryResponse", () => {
  it("maps labels back to their real ids", () => {
    expect(
      validateSummaryResponse(
        { summaries: [{ item: "i2", points: ["Write a report"] }] },
        REQ,
      ),
    ).toEqual({
      summaries: [{ itemId: "item-2", points: ["Write a report"] }],
    });
  });

  it("accepts a bare array of summaries", () => {
    expect(validateSummaryResponse([{ item: "i1", points: ["Do it"] }], REQ)).toEqual({
      summaries: [{ itemId: "item-1", points: ["Do it"] }],
    });
  });

  it("drops unknown labels, repeats and malformed entries", () => {
    const result = validateSummaryResponse(
      {
        summaries: [
          { item: "i9", points: ["Unknown"] },
          { item: "i1", points: ["First"] },
          { item: "i1", points: ["Repeat"] },
          { item: " i2 ", points: ["Spaced"] },
          { item: "i1" },
          { points: ["No item"] },
          null,
          "nope",
        ],
      },
      REQ,
    );
    expect(result).toEqual({
      summaries: [
        { itemId: "item-1", points: ["First"] },
        { itemId: "item-2", points: ["Spaced"] },
      ],
    });
  });

  it("strips point prefixes", () => {
    const result = validateSummaryResponse(
      {
        summaries: [
          {
            item: "i1",
            points: ["- one", "* two", "• three", "1. four", "2) five"],
          },
        ],
      },
      REQ,
    );
    expect(result).toEqual({
      summaries: [
        { itemId: "item-1", points: ["one", "two", "three", "four", "five"] },
      ],
    });
  });

  it("collapses whitespace in points", () => {
    const result = validateSummaryResponse(
      {
        summaries: [
          { item: "i1", points: ["  first \n\t point  ", "a   b"] },
        ],
      },
      REQ,
    );
    expect(result).toEqual({
      summaries: [{ itemId: "item-1", points: ["first point", "a b"] }],
    });
  });

  it("caps points at six and each point at 240 characters", () => {
    const many = Array.from({ length: 8 }, (_, i) => `point ${i}`);
    expect(
      validateSummaryResponse({ summaries: [{ item: "i1", points: many }] }, REQ),
    ).toEqual({
      summaries: [{ itemId: "item-1", points: many.slice(0, 6) }],
    });

    const long = "x".repeat(300);
    const result = validateSummaryResponse(
      { summaries: [{ item: "i1", points: [long] }] },
      REQ,
    );
    expect(result).toEqual({
      summaries: [{ itemId: "item-1", points: [long.slice(0, 240)] }],
    });
  });

  it("returns an error string for wrong shapes and no usable items", () => {
    for (const raw of [null, "nope", 42, { summaries: "nope" }, { foo: [] }]) {
      expect(typeof validateSummaryResponse(raw, REQ)).toBe("string");
    }
    expect(typeof validateSummaryResponse({ summaries: [] }, REQ)).toBe("string");
    expect(
      validateSummaryResponse(
        {
          summaries: [
            { item: "i9", points: ["Unknown"] },
            { item: "i1" },
            null,
          ],
        },
        REQ,
      ),
    ).toBe("Summary response must include at least one item");
  });
});
