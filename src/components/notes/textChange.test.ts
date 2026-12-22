import { describe, expect, it } from "vitest";
import { minimalChange } from "./textChange";

function apply(before: string, after: string): string {
  const change = minimalChange(before, after);
  if (!change) return before;
  return before.slice(0, change.from) + change.insert + before.slice(change.to);
}

function expectValid(before: string, after: string) {
  const change = minimalChange(before, after);
  expect(change).not.toBeNull();
  if (!change) return;
  expect(change.from).toBeGreaterThanOrEqual(0);
  expect(change.from).toBeLessThanOrEqual(change.to);
  expect(change.to).toBeLessThanOrEqual(before.length);
  expect(apply(before, after)).toBe(after);
}

describe("minimalChange", () => {
  it("returns null when both strings are equal", () => {
    expect(minimalChange("", "")).toBeNull();
    expect(minimalChange("same", "same")).toBeNull();
    expect(minimalChange("a😀b", "a😀b")).toBeNull();
  });

  it("finds a pure insertion", () => {
    expect(minimalChange("hello world", "hello brave world")).toEqual({
      from: 6,
      to: 6,
      insert: "brave ",
    });
    expect(minimalChange("", "abc")).toEqual({ from: 0, to: 0, insert: "abc" });
    expect(minimalChange("ab", "ab\n")).toEqual({ from: 2, to: 2, insert: "\n" });
  });

  it("finds a pure deletion", () => {
    expect(minimalChange("hello brave world", "hello world")).toEqual({
      from: 6,
      to: 12,
      insert: "",
    });
    expect(minimalChange("abc", "")).toEqual({ from: 0, to: 3, insert: "" });
  });

  it("finds a replacement without touching equal prefix or suffix", () => {
    expect(minimalChange("the quick fox", "the slow fox")).toEqual({
      from: 4,
      to: 9,
      insert: "slow",
    });
    expect(minimalChange("aaa", "aba")).toEqual({
      from: 1,
      to: 2,
      insert: "b",
    });
  });

  it("handles whole-document replacement", () => {
    expect(minimalChange("abc", "xyz")).toEqual({
      from: 0,
      to: 3,
      insert: "xyz",
    });
  });

  it("does not split a surrogate pair when the prefix ends inside it", () => {
    expect(minimalChange("a😀b", "a😁b")).toEqual({
      from: 1,
      to: 3,
      insert: "😁",
    });
    expect(minimalChange("😀a", "😁a")).toEqual({
      from: 0,
      to: 2,
      insert: "😁",
    });
    expect(minimalChange("a😀", "a😁")).toEqual({
      from: 1,
      to: 3,
      insert: "😁",
    });
  });

  it("does not split a surrogate pair when the suffix starts inside it", () => {
    // Both emoji share the same low surrogate, so a naive suffix would start
    // at the low surrogate.
    expect(minimalChange("😀x", "🦀x")).toEqual({
      from: 0,
      to: 2,
      insert: "🦀",
    });
    expectValid("😀x", "🦀x");
    expectValid("\uD83D\uDE00", "x\uDE00");
    expectValid("a\uD83D\uDE00b", "a\uD83D\uDE01b");
  });

  it("keeps the common suffix intact", () => {
    expect(minimalChange("a😀b", "a😀c")).toEqual({
      from: 3,
      to: 4,
      insert: "c",
    });
    expect(minimalChange("prefix middle suffix", "prefix end suffix")).toEqual(
      { from: 7, to: 13, insert: "end" },
    );
  });

  it("never produces a partial surrogate pair", () => {
    const cases: Array<[string, string]> = [
      ["a😀b", "a😁b"],
      ["😀😀", "😀😁"],
      ["😁😀", "😀😀"],
      ["x😀", "y😀"],
      ["😀", "😀😀"],
      ["😀😀", "😀"],
      ["a\uD83D\uDE00b", "a\uD83D\uDE01b"],
      ["\uD83D\uDE00x", "\uD83E\uDE00x"],
      ["a\uD83D\uDE00", "b\uD83D\uDE00"],
    ];

    for (const [before, after] of cases) {
      expectValid(before, after);
      const change = minimalChange(before, after);
      if (!change) continue;
      const beforeFrom = before.charCodeAt(change.from - 1);
      const beforeAt = before.charCodeAt(change.from);
      const splitsBefore =
        change.from > 0 &&
        beforeFrom >= 0xd800 &&
        beforeFrom <= 0xdbff &&
        beforeAt >= 0xdc00 &&
        beforeAt <= 0xdfff;
      expect(splitsBefore).toBe(false);
      const beforeEndBefore = before.charCodeAt(change.to - 1);
      const beforeEndAt = before.charCodeAt(change.to);
      const splitsBeforeEnd =
        change.to > 0 &&
        change.to < before.length &&
        beforeEndBefore >= 0xd800 &&
        beforeEndBefore <= 0xdbff &&
        beforeEndAt >= 0xdc00 &&
        beforeEndAt <= 0xdfff;
      expect(splitsBeforeEnd).toBe(false);
    }
  });

  it("handles CRLF normalisation changes", () => {
    expectValid("a\r\nb", "a\nb");
    const change = minimalChange("a\r\nb", "a\nb");
    expect(change && apply("a\r\nb", "a\nb")).toBe("a\nb");
  });
});
