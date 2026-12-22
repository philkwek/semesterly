import { describe, expect, it } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import { parseSummaryRequest } from "./summaryRequest";

const VALID = {
  items: [
    { id: "item-1", title: "Problem Set 1", description: "Solve all questions." },
    { id: "item-2", title: "Lab 2", description: "Write a report." },
  ],
};

describe("parseSummaryRequest", () => {
  it("accepts a valid request and returns only contract fields", () => {
    expect(parseSummaryRequest({ ...VALID, extra: "ignored" })).toEqual({ value: VALID });
    expect(
      parseSummaryRequest({
        items: [{ ...VALID.items[0], notes: "Extra field" }],
      }),
    ).toEqual({ value: { items: [VALID.items[0]] } });
  });

  it("trims ids and titles, collapses newlines and trims descriptions", () => {
    const result = parseSummaryRequest({
      items: [
        {
          id: "  item-1  ",
          title: "  Problem\nSet 1  ",
          description: "  Solve all.\n\nShow work.  ",
        },
      ],
    });
    expect(result).toEqual({
      value: {
        items: [
          {
            id: "item-1",
            title: "Problem Set 1",
            description: "Solve all.\n\nShow work.",
          },
        ],
      },
    });
  });

  it("cuts items to summaryMaxItems and descriptions to summaryMaxChars", () => {
    const many = Array.from({ length: AI_LIMITS.summaryMaxItems + 3 }, (_, i) => ({
      id: `item-${i}`,
      title: `Item ${i}`,
      description: "Some description",
    }));
    const cutItems = parseSummaryRequest({ items: many });
    expect("value" in cutItems && cutItems.value.items).toHaveLength(AI_LIMITS.summaryMaxItems);

    const long = "x".repeat(AI_LIMITS.summaryMaxChars + 50);
    const cutDescription = parseSummaryRequest({
      items: [{ id: "i1", title: "Title", description: `  ${long}  ` }],
    });
    expect(
      "value" in cutDescription && cutDescription.value.items[0].description,
    ).toHaveLength(AI_LIMITS.summaryMaxChars);
  });

  it("drops malformed entries", () => {
    const result = parseSummaryRequest({
      items: [
        null,
        "nope",
        { id: 1, title: "Bad id", description: "Text" },
        { id: "  ", title: "Blank id", description: "Text" },
        { id: "i1", title: 5, description: "Text" },
        { id: "i2", title: "  ", description: "Text" },
        { id: "i3", title: "No description" },
        { id: "i4", title: "Blank description", description: "  \n " },
        { id: " i5 ", title: "  Good  ", description: "  Yes  " },
      ],
    });
    expect(result).toEqual({
      value: { items: [{ id: "i5", title: "Good", description: "Yes" }] },
    });
  });

  it("requires at least one valid item", () => {
    expect(parseSummaryRequest({ items: [] })).toMatchObject({ error: "invalid_input" });
    expect(parseSummaryRequest({})).toMatchObject({ error: "invalid_input" });
    expect(parseSummaryRequest({ items: [{ id: "i1" }] })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("rejects non-object bodies", () => {
    expect(parseSummaryRequest(null)).toMatchObject({ error: "invalid_input" });
    expect(parseSummaryRequest("summary")).toMatchObject({ error: "invalid_input" });
    expect(parseSummaryRequest([])).toMatchObject({ error: "invalid_input" });
  });
});
