import { describe, expect, it } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import {
  countMeaningfulChars,
  hasUsableTextLayer,
  isLikelyRelevant,
  joinPages,
} from "@/lib/ai/pdfText";

describe("countMeaningfulChars", () => {
  it("counts non-whitespace characters only", () => {
    expect(countMeaningfulChars("")).toBe(0);
    expect(countMeaningfulChars("  \n\t \r\n")).toBe(0);
    expect(countMeaningfulChars(" a b\nc\t")).toBe(3);
    expect(countMeaningfulChars("CS2040S Midterm 30%")).toBe(17);
  });
});

describe("hasUsableTextLayer", () => {
  it("is false for empty or near-empty pages", () => {
    expect(hasUsableTextLayer("")).toBe(false);
    expect(hasUsableTextLayer("   \n  ")).toBe(false);
    expect(hasUsableTextLayer(" a".repeat(99))).toBe(false);
  });

  it("is true at 100 meaningful characters or more", () => {
    expect(hasUsableTextLayer("a".repeat(100))).toBe(true);
    expect(hasUsableTextLayer(`word `.repeat(25))).toBe(true);
  });

  it("ignores whitespace toward the threshold", () => {
    expect(hasUsableTextLayer(`${"a".repeat(99)}${" ".repeat(50)}`)).toBe(false);
  });
});

describe("isLikelyRelevant", () => {
  it("matches assessment keywords case-insensitively", () => {
    const samples = [
      "Final grade: 40%",
      "Continuous Assessment",
      "Assignment 2",
      "Deadline: Friday",
      "Due 12 March",
      "Submission portal",
      "Submit via Canvas",
      "Pop quiz",
      "Final EXAM",
      "Midterm test",
      "Mid-term test",
      "Group Project",
      "Presentation slides",
      "Grading rubric",
      "Weightage 20",
      "Topics for Week 3",
      "week12 overview",
    ];
    for (const sample of samples) {
      expect(isLikelyRelevant(sample)).toBe(true);
    }
  });

  it("returns false when no keyword matches", () => {
    expect(isLikelyRelevant("")).toBe(false);
    expect(isLikelyRelevant("Course outline and lecture schedule")).toBe(false);
    expect(isLikelyRelevant("Topics: arrays, linked lists, trees")).toBe(false);
    expect(isLikelyRelevant("week without a number")).toBe(false);
  });
});

describe("joinPages", () => {
  it("sorts pages, prefixes headers and joins with blank lines", () => {
    const result = joinPages([
      { pageNumber: 2, text: "Second" },
      { pageNumber: 1, text: "First" },
    ]);
    expect(result).toEqual({
      text: "--- Page 1 ---\nFirst\n\n--- Page 2 ---\nSecond",
      truncated: false,
    });
  });

  it("trims page text and the overall result", () => {
    const result = joinPages([{ pageNumber: 1, text: "  hello world  \n" }]);
    expect(result.text).toBe("--- Page 1 ---\nhello world");
    expect(result.truncated).toBe(false);
  });

  it("keeps empty pages as headers", () => {
    const result = joinPages([
      { pageNumber: 1, text: "" },
      { pageNumber: 2, text: "text" },
    ]);
    expect(result.text).toBe("--- Page 1 ---\n\n\n--- Page 2 ---\ntext");
  });

  it("returns empty text for no pages", () => {
    expect(joinPages([])).toEqual({ text: "", truncated: false });
  });

  it("truncates at maxChars and reports truncated", () => {
    const pages = [
      { pageNumber: 1, text: "a".repeat(1000) },
      { pageNumber: 2, text: "b".repeat(1000) },
    ];
    const result = joinPages(pages, 50);
    expect(result.truncated).toBe(true);
    expect(result.text).toBe("--- Page 1 ---\n" + "a".repeat(35));
    expect(result.text.length).toBe(50);
  });

  it("does not mark truncated when exactly at maxChars", () => {
    const full = joinPages([{ pageNumber: 1, text: "abc" }]);
    const result = joinPages([{ pageNumber: 1, text: "abc" }], full.text.length);
    expect(result.truncated).toBe(false);
    expect(result.text).toBe(full.text);
  });

  it("defaults maxChars to AI_LIMITS.outlineMaxChars", () => {
    const pages = [{ pageNumber: 1, text: "x".repeat(AI_LIMITS.outlineMaxChars + 100) }];
    const result = joinPages(pages);
    expect(result.truncated).toBe(true);
    expect(result.text.length).toBe(AI_LIMITS.outlineMaxChars);
  });
});
