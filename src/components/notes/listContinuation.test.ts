import { describe, expect, it } from "vitest";
import { continueMarkdownList } from "./listContinuation";

describe("continueMarkdownList", () => {
  it("continues unordered list items", () => {
    const value = "- item";
    const result = continueMarkdownList(value, value.length);
    expect(result).toEqual({ value: "- item\n- ", caret: "- item\n- ".length });
  });

  it("keeps the bullet or plus marker", () => {
    expect(continueMarkdownList("* a", 3)).toEqual({
      value: "* a\n* ",
      caret: 6,
    });
    expect(continueMarkdownList("+ a", 3)).toEqual({
      value: "+ a\n+ ",
      caret: 6,
    });
  });

  it("increments ordered list numbers and keeps the delimiter", () => {
    const first = "1. first";
    expect(continueMarkdownList(first, first.length)).toEqual({
      value: "1. first\n2. ",
      caret: "1. first\n2. ".length,
    });
    const ninth = "9. ninth";
    expect(continueMarkdownList(ninth, ninth.length)).toEqual({
      value: "9. ninth\n10. ",
      caret: "9. ninth\n10. ".length,
    });
    const paren = "3) third";
    expect(continueMarkdownList(paren, paren.length)).toEqual({
      value: "3) third\n4) ",
      caret: "3) third\n4) ".length,
    });
  });

  it("continues task items with a fresh unchecked checkbox", () => {
    const unchecked = "- [ ] buy milk";
    expect(continueMarkdownList(unchecked, unchecked.length)).toEqual({
      value: "- [ ] buy milk\n- [ ] ",
      caret: "- [ ] buy milk\n- [ ] ".length,
    });
    const checked = "- [x] done";
    expect(continueMarkdownList(checked, checked.length)).toEqual({
      value: "- [x] done\n- [ ] ",
      caret: "- [x] done\n- [ ] ".length,
    });
    const ordered = "2. [ ] next";
    expect(continueMarkdownList(ordered, ordered.length)).toEqual({
      value: "2. [ ] next\n3. [ ] ",
      caret: "2. [ ] next\n3. [ ] ".length,
    });
  });

  it("preserves indentation for nested items", () => {
    const nested = "  - [ ] nested";
    expect(continueMarkdownList(nested, nested.length)).toEqual({
      value: "  - [ ] nested\n  - [ ] ",
      caret: "  - [ ] nested\n  - [ ] ".length,
    });
  });

  it("splits the current item at the caret and puts the caret after the new marker", () => {
    const value = "- hello";
    const result = continueMarkdownList(value, 4);
    expect(result).toEqual({ value: "- he\n- llo", caret: 7 });
    expect(result?.value.slice(0, result.caret)).toBe("- he\n- ");
    expect(result?.value.slice(result.caret)).toBe("llo");
  });

  it("ends the list when Enter is pressed on an empty item", () => {
    const value = "- foo\n- ";
    expect(continueMarkdownList(value, value.length)).toEqual({
      value: "- foo\n",
      caret: 6,
    });
    expect(continueMarkdownList("- ", 2)).toEqual({ value: "", caret: 0 });
    expect(continueMarkdownList("- [ ] ", 6)).toEqual({ value: "", caret: 0 });
    expect(continueMarkdownList("  - ", 4)).toEqual({ value: "", caret: 0 });
    expect(continueMarkdownList("1. ", 3)).toEqual({ value: "", caret: 0 });
  });

  it("returns null when the caret is not in a list item", () => {
    expect(continueMarkdownList("plain text", 10)).toBeNull();
    expect(continueMarkdownList("", 0)).toBeNull();
    expect(continueMarkdownList("-no space", 9)).toBeNull();
    expect(continueMarkdownList("1.no space", 10)).toBeNull();
  });

  it("returns null when the caret is before the item text", () => {
    expect(continueMarkdownList("- item", 0)).toBeNull();
    expect(continueMarkdownList("- [ ] task", 2)).toBeNull();
    expect(continueMarkdownList("2. b", 0)).toBeNull();
    expect(continueMarkdownList("- item", 2)).toEqual({
      value: "- \n- item",
      caret: 5,
    });
  });

  it("uses the existing line ending style", () => {
    const value = "- a\r\n- b";
    expect(continueMarkdownList(value, value.length)).toEqual({
      value: "- a\r\n- b\r\n- ",
      caret: "- a\r\n- b\r\n- ".length,
    });
    const empty = "- a\r\n- ";
    expect(continueMarkdownList(empty, empty.length)).toEqual({
      value: "- a\r\n",
      caret: 5,
    });
  });
});
