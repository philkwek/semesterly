import { describe, expect, it } from "vitest";
import { applyFormat, type FormatAction } from "./markdownFormat";

function run(value: string, from: number, to: number, action: FormatAction) {
  return applyFormat(value, from, to, action);
}

function applyAt(marked: string, action: FormatAction) {
  const caret = marked.indexOf("|");
  if (caret !== -1) {
    const value = marked.slice(0, caret) + marked.slice(caret + 1);
    return applyFormat(value, caret, caret, action);
  }
  const open = marked.indexOf("{");
  const close = marked.indexOf("}");
  if (open !== -1 && close !== -1 && close > open) {
    const value =
      marked.slice(0, open) + marked.slice(open + 1, close) + marked.slice(close + 1);
    return applyFormat(value, open, close - 1, action);
  }
  throw new Error(`No caret or selection in ${marked}`);
}

describe("inline formatting", () => {
  it("wraps a selection and selects the inner text", () => {
    expect(run("hello", 0, 5, "bold")).toEqual({
      value: "**hello**",
      from: 2,
      to: 7,
    });
    expect(run("hello", 0, 5, "italic")).toEqual({
      value: "*hello*",
      from: 1,
      to: 6,
    });
    expect(run("hello", 0, 5, "strikethrough")).toEqual({
      value: "~~hello~~",
      from: 2,
      to: 7,
    });
    expect(run("hello", 0, 5, "code")).toEqual({
      value: "`hello`",
      from: 1,
      to: 6,
    });
  });

  it("clamps, orders and trims around a selection", () => {
    expect(run("hello", 5, 0, "bold")).toEqual({
      value: "**hello**",
      from: 2,
      to: 7,
    });
    expect(run("hello", -5, 99, "bold")).toEqual({
      value: "**hello**",
      from: 2,
      to: 7,
    });
    expect(run("  hello  ", 0, 9, "bold")).toEqual({
      value: "  **hello**  ",
      from: 4,
      to: 9,
    });
  });

  it("treats an all-whitespace selection as empty at from", () => {
    expect(run("   ", 0, 3, "bold")).toEqual({
      value: "****   ",
      from: 2,
      to: 2,
    });
  });

  it("toggles markers just outside and just inside the selection", () => {
    expect(run("**hello**", 2, 7, "bold")).toEqual({
      value: "hello",
      from: 0,
      to: 5,
    });
    expect(run("**hello**", 0, 9, "bold")).toEqual({
      value: "hello",
      from: 0,
      to: 5,
    });
    expect(run("~~hello~~", 2, 7, "strikethrough")).toEqual({
      value: "hello",
      from: 0,
      to: 5,
    });
    expect(run("`hello`", 1, 6, "code")).toEqual({
      value: "hello",
      from: 0,
      to: 5,
    });
  });

  it("distinguishes bold and italic asterisk runs", () => {
    expect(run("**x**", 2, 3, "italic")).toEqual({
      value: "***x***",
      from: 3,
      to: 4,
    });
    expect(run("***x***", 3, 4, "italic")).toEqual({
      value: "**x**",
      from: 2,
      to: 3,
    });
    expect(run("***x***", 3, 4, "bold")).toEqual({
      value: "*x*",
      from: 1,
      to: 2,
    });
    expect(run("*x*", 1, 2, "bold")).toEqual({
      value: "***x***",
      from: 3,
      to: 4,
    });
    expect(run("*x*", 0, 3, "bold")).toEqual({
      value: "***x***",
      from: 2,
      to: 5,
    });
    expect(run("**x**", 0, 5, "italic")).toEqual({
      value: "***x***",
      from: 1,
      to: 6,
    });
    expect(run("***x***", 0, 7, "bold")).toEqual({
      value: "*x*",
      from: 0,
      to: 3,
    });
    expect(run("***x***", 0, 7, "italic")).toEqual({
      value: "**x**",
      from: 0,
      to: 5,
    });
  });

  it("recognises underscore markers when removing", () => {
    expect(run("_x_", 1, 2, "italic")).toEqual({
      value: "x",
      from: 0,
      to: 1,
    });
    expect(run("__x__", 2, 3, "bold")).toEqual({
      value: "x",
      from: 0,
      to: 1,
    });
    expect(run("_x_", 0, 3, "italic")).toEqual({
      value: "x",
      from: 0,
      to: 1,
    });
    expect(run("__x__", 0, 5, "bold")).toEqual({
      value: "x",
      from: 0,
      to: 1,
    });
  });

  it("round-trips toggling on and off", () => {
    for (const action of ["bold", "italic", "strikethrough", "code"] as const) {
      const added = run("hello", 0, 5, action);
      const removed = run(added.value, added.from, added.to, action);
      expect(removed.value).toBe("hello");
      expect(removed.from).toBe(0);
      expect(removed.to).toBe(5);
    }
  });

  it("formats a whole word when the caret is inside it", () => {
    expect(run("hello world", 2, 2, "bold")).toEqual({
      value: "**hello** world",
      from: 4,
      to: 4,
    });
    expect(run("café", 2, 2, "italic")).toEqual({
      value: "*café*",
      from: 3,
      to: 3,
    });
    expect(run("日本語", 1, 1, "bold")).toEqual({
      value: "**日本語**",
      from: 3,
      to: 3,
    });
    expect(run("привет", 3, 3, "strikethrough")).toEqual({
      value: "~~привет~~",
      from: 5,
      to: 5,
    });
  });

  it("toggles a wrapped word with the caret inside it", () => {
    expect(run("**hello**", 4, 4, "bold")).toEqual({
      value: "hello",
      from: 2,
      to: 2,
    });
  });

  it("inserts an empty marker pair and removes it on repeat", () => {
    for (const action of ["bold", "italic", "strikethrough", "code"] as const) {
      const inserted = run("hello world", 5, 5, action);
      const removed = run(inserted.value, inserted.from, inserted.from, action);
      expect(removed.value).toBe("hello world");
      expect(removed.from).toBe(5);
      expect(removed.to).toBe(5);
    }
    expect(run("****", 2, 2, "bold")).toEqual({ value: "", from: 0, to: 0 });
  });

  it("wraps and unwraps each line of a multi-line selection", () => {
    expect(run("one\ntwo", 0, 7, "bold")).toEqual({
      value: "**one**\n**two**",
      from: 2,
      to: 13,
    });
    const wrapped = run("one\ntwo", 0, 7, "bold");
    expect(run(wrapped.value, 0, wrapped.value.length, "bold")).toEqual({
      value: "one\ntwo",
      from: 0,
      to: 7,
    });
  });

  it("wraps and unwraps only the selected slice on a partial multi-line selection", () => {
    const wrapped = run("hello world\nfoo bar", 6, 15, "bold");
    expect(wrapped).toEqual({
      value: "hello **world**\n**foo** bar",
      from: 8,
      to: 21,
    });
    expect(run(wrapped.value, wrapped.from, wrapped.to, "bold")).toEqual({
      value: "hello world\nfoo bar",
      from: 6,
      to: 15,
    });
  });

  it("wraps after list, quote and heading prefixes on each line", () => {
    const value = "- one\n  > two";
    expect(run(value, 0, value.length, "bold").value).toBe(
      "- **one**\n  > **two**",
    );
    const headingAndTask = "## one\n- [ ] two";
    expect(run(headingAndTask, 0, headingAndTask.length, "italic").value).toBe(
      "## *one*\n- [ ] *two*",
    );
  });

  it("skips blank lines in multi-line inline selections", () => {
    expect(run("one\n\ntwo", 0, 8, "bold").value).toBe(
      "**one**\n\n**two**",
    );
  });

  it("leaves already wrapped lines alone when wrapping the rest", () => {
    const result = run("**one**\ntwo", 0, 11, "bold");
    expect(result.value).toBe("**one**\n**two**");
    expect(result.from).toBe(10);
    expect(result.to).toBe(13);
  });

  it("handles CRLF lines without splitting them", () => {
    expect(run("a\r\nb", 0, 4, "bold").value).toBe("**a**\r\n**b**");
    expect(run("a\r\nb", 2, 2, "bold").value).toBe("**a**\r\nb");
  });
});

describe("empty pair asterisk runs", () => {
  it("adds italic inside an empty bold pair and toggles it back", () => {
    const italic = applyAt("**|**", "italic");
    expect(italic).toEqual({ value: "******", from: 3, to: 3 });
    expect(run(italic.value, 3, 3, "italic")).toEqual({
      value: "****",
      from: 2,
      to: 2,
    });
  });

  it("applies the run rule for bold on empty asterisk runs", () => {
    expect(applyAt("***|***", "bold")).toEqual({
      value: "**",
      from: 1,
      to: 1,
    });
    expect(applyAt("*|*", "bold")).toEqual({
      value: "******",
      from: 3,
      to: 3,
    });
    expect(applyAt("**|**", "bold")).toEqual({
      value: "",
      from: 0,
      to: 0,
    });
  });
});

describe("span toggling anywhere on the line", () => {
  it("toggles inside bold, italic, strikethrough and code spans", () => {
    expect(applyAt("**hello wo|rld**", "bold")).toEqual({
      value: "hello world",
      from: 8,
      to: 8,
    });
    expect(applyAt("**a {b c} d**", "bold")).toEqual({
      value: "a b c d",
      from: 2,
      to: 5,
    });
    expect(applyAt("*a b|c d*", "italic")).toEqual({
      value: "a bc d",
      from: 3,
      to: 3,
    });
    expect(applyAt("***a b|c d***", "bold")).toEqual({
      value: "*a bc d*",
      from: 4,
      to: 4,
    });
    expect(applyAt("~~a b|c~~", "strikethrough")).toEqual({
      value: "a bc",
      from: 3,
      to: 3,
    });
    expect(applyAt("`a b|c`", "code")).toEqual({
      value: "a bc",
      from: 3,
      to: 3,
    });
  });

  it("adds italic to the word inside a bold span without losing bold", () => {
    expect(applyAt("**hello wo|rld**", "italic")).toEqual({
      value: "**hello *world***",
      from: 11,
      to: 11,
    });
  });

  it("wraps words between spans and ignores delimiters next to spaces", () => {
    expect(applyAt("**a** b|b **c**", "bold")).toEqual({
      value: "**a** **bb** **c**",
      from: 9,
      to: 9,
    });
    expect(applyAt("2 * x|y * 3", "italic")).toEqual({
      value: "2 * *xy* * 3",
      from: 6,
      to: 6,
    });
  });

  it("ignores asterisks inside inline code", () => {
    expect(applyAt("`**` wo|rd **x**", "bold")).toEqual({
      value: "`**` **word** **x**",
      from: 9,
      to: 9,
    });
  });
});

describe("merging spans", () => {
  it("merges bold, italic and strikethrough spans into one wrapper", () => {
    expect(applyAt("{**a** b **c**}", "bold")).toEqual({
      value: "**a b c**",
      from: 2,
      to: 7,
    });
    expect(applyAt("{*a* b *c*}", "italic")).toEqual({
      value: "*a b c*",
      from: 1,
      to: 6,
    });
    expect(applyAt("{~~a~~ b ~~c~~}", "strikethrough")).toEqual({
      value: "~~a b c~~",
      from: 2,
      to: 7,
    });
  });

  it("merges spans per line in multi-line selections", () => {
    const result = run(
      "**a** b **c**\n**d** e **f**",
      0,
      "**a** b **c**\n**d** e **f**".length,
      "bold",
    );
    expect(result.value).toBe("**a b c**\n**d e f**");
  });
});

describe("inline formatting next to block markers", () => {
  it("wraps only the content of a whole selected line and toggles back", () => {
    for (const [line, wrapped] of [
      ["- [ ] a", "- [ ] **a**"],
      ["# H", "# **H**"],
      ["- a", "- **a**"],
      ["1. a", "1. **a**"],
      ["> a", "> **a**"],
    ]) {
      const added = run(line, 0, line.length, "bold");
      expect(added.value).toBe(wrapped);
      expect(run(added.value, added.from, added.to, "bold").value).toBe(line);
    }
  });

  it("does nothing when the selection is only the marker", () => {
    expect(run("- [ ] a", 0, 5, "code")).toEqual({
      value: "- [ ] a",
      from: 0,
      to: 5,
    });
    expect(run("# H", 0, 2, "italic")).toEqual({ value: "# H", from: 0, to: 2 });
  });
});

describe("caret in a block marker", () => {
  it("formats after the marker instead of inside it", () => {
    expect(applyAt("- [|x] a", "bold")).toEqual({
      value: "- [x] **a**",
      from: 8,
      to: 8,
    });
    expect(applyAt("|- ", "bold")).toEqual({ value: "- ****", from: 4, to: 4 });
    expect(applyAt("-| ", "italic")).toEqual({ value: "- **", from: 3, to: 3 });
  });
});

describe("inside an inline code span", () => {
  it("formats the whole code span and toggles back", () => {
    for (const action of ["bold", "italic", "strikethrough"] as const) {
      for (const marked of ["a `{code} b` c", "a `co|de b` c"]) {
        const added = applyAt(marked, action);
        const marker = { bold: "**", italic: "*", strikethrough: "~~" }[action];
        expect(added.value).toBe(`a ${marker}\`code b\`${marker} c`);
        expect(run(added.value, added.from, added.to, action).value).toBe(
          "a `code b` c",
        );
      }
    }
    expect(applyAt("a `co|de b` c", "bold")).toMatchObject({ from: 7, to: 7 });
  });
});

describe("partly overlapping spans", () => {
  it("widens the selection to cover same-kind spans", () => {
    expect(applyAt("**a{b** cd}", "bold")).toEqual({
      value: "**ab cd**",
      from: 2,
      to: 7,
    });
    expect(applyAt("{ab **c}d**", "bold").value).toBe("**ab cd**");
    expect(applyAt("*a{b* c *d}e*", "italic").value).toBe("*ab c de*");
  });

  it("widens to a whole code span for other actions", () => {
    expect(applyAt("`a{b` cd}", "bold").value).toBe("**`ab` cd**");
    expect(applyAt("**x `a{b`** cd}", "bold").value).toBe("**x `ab` cd**");
  });
});

describe("link action", () => {
  it("wraps selected text and selects the url placeholder", () => {
    expect(run("hello", 0, 5, "link")).toEqual({
      value: "[hello](url)",
      from: 8,
      to: 11,
    });
  });

  it("uses the selected url as both label and destination, selecting the label", () => {
    expect(run("https://x", 0, 9, "link")).toEqual({
      value: "[https://x](https://x)",
      from: 1,
      to: 10,
    });
  });

  it("inserts a placeholder link when the caret is not in a word", () => {
    expect(run("hi  there", 3, 3, "link")).toEqual({
      value: "hi [text](url) there",
      from: 4,
      to: 8,
    });
  });

  it("links the word when the caret is inside a word", () => {
    expect(run("hello", 2, 2, "link")).toEqual({
      value: "[hello](url)",
      from: 8,
      to: 11,
    });
  });

  it("links the whole url when the caret is inside a url", () => {
    expect(run("see https://example.com. next", 10, 10, "link")).toEqual({
      value: "see [https://example.com](https://example.com). next",
      from: 5,
      to: 24,
    });
  });

  it("removes an existing link and selects its label", () => {
    expect(run("see [label](https://x) ok", 5, 10, "link")).toEqual({
      value: "see label ok",
      from: 4,
      to: 9,
    });
    expect(run("see [label](https://x) ok", 7, 7, "link")).toEqual({
      value: "see label ok",
      from: 4,
      to: 9,
    });
    expect(run("see [label](https://x) ok", 4, 22, "link")).toEqual({
      value: "see label ok",
      from: 4,
      to: 9,
    });
  });
});

describe("heading actions", () => {
  it("adds a heading and selects the changed line", () => {
    expect(run("hello", 0, 5, "heading1")).toEqual({
      value: "# hello",
      from: 0,
      to: 7,
    });
    expect(run("hello", 0, 5, "heading2").value).toBe("## hello");
    expect(run("hello", 0, 5, "heading3").value).toBe("### hello");
  });

  it("replaces an existing heading level", () => {
    expect(run("# hello", 0, 7, "heading2")).toEqual({
      value: "## hello",
      from: 0,
      to: 8,
    });
    expect(run("hello", 0, 5, "heading1").value).toBe("# hello");
  });

  it("removes a heading when all non-blank lines already have that level", () => {
    expect(run("## hello", 0, 8, "heading2")).toEqual({
      value: "hello",
      from: 0,
      to: 5,
    });
    expect(run("# a\n# b", 0, 7, "heading1")).toEqual({
      value: "a\nb",
      from: 0,
      to: 3,
    });
  });

  it("keeps the caret at the same character for an empty selection", () => {
    expect(run("hello", 2, 2, "heading1")).toEqual({
      value: "# hello",
      from: 4,
      to: 4,
    });
    expect(run("## hello", 4, 4, "heading2")).toEqual({
      value: "hello",
      from: 1,
      to: 1,
    });
  });

  it("skips blank lines in multi-line selections and handles a lone blank line", () => {
    expect(run("a\n\nb", 0, 4, "heading1").value).toBe("# a\n\n# b");
    expect(run("a\n\nb", 2, 2, "heading1")).toEqual({
      value: "a\n# \nb",
      from: 4,
      to: 4,
    });
    expect(run("", 0, 0, "heading2")).toEqual({
      value: "## ",
      from: 3,
      to: 3,
    });
  });

  it("replaces list markers and respects quote prefixes", () => {
    expect(applyAt("- it|em", "heading1")).toEqual({
      value: "# item",
      from: 4,
      to: 4,
    });
    expect(applyAt("- [x] a|", "heading2")).toEqual({
      value: "## a",
      from: 4,
      to: 4,
    });
    expect(applyAt("> a|", "heading1")).toEqual({
      value: "> # a",
      from: 5,
      to: 5,
    });
    expect(applyAt("> ## a|", "heading1")).toEqual({
      value: "> # a",
      from: 5,
      to: 5,
    });
  });

  it("does not include a line that the selection ends before", () => {
    expect(run("a\nb", 0, 2, "heading1").value).toBe("# a\nb");
  });
});

describe("list actions", () => {
  it("adds bullets, numbers and tasks", () => {
    expect(run("a", 0, 1, "bulletList")).toEqual({
      value: "- a",
      from: 0,
      to: 3,
    });
    expect(run("a\nb\nc", 0, 5, "numberedList")).toEqual({
      value: "1. a\n2. b\n3. c",
      from: 0,
      to: 14,
    });
    expect(run("- a", 0, 3, "taskList")).toEqual({
      value: "- [ ] a",
      from: 0,
      to: 7,
    });
  });

  it("replaces another marker instead of stacking", () => {
    expect(run("- [x] a", 0, 7, "bulletList").value).toBe("- a");
    expect(run("1. a", 0, 4, "bulletList").value).toBe("- a");
    expect(run("- a", 0, 3, "numberedList").value).toBe("1. a");
    expect(run("  * a", 0, 5, "taskList").value).toBe("  - [ ] a");
  });

  it("keeps existing task lines when only other lines need converting", () => {
    const result = run("- [x] done\n- todo", 0, 17, "taskList");
    expect(result.value).toBe("- [x] done\n- [ ] todo");
    expect(result.from).toBe(0);
    expect(result.to).toBe(21);
  });

  it("removes a list when all non-blank lines already have that kind", () => {
    expect(run("- a", 0, 3, "bulletList")).toEqual({
      value: "a",
      from: 0,
      to: 1,
    });
    expect(run("1. a\n2. b", 0, 9, "numberedList")).toEqual({
      value: "a\nb",
      from: 0,
      to: 3,
    });
    expect(run("- [x] done\n- [ ] todo", 0, 21, "taskList")).toEqual({
      value: "done\ntodo",
      from: 0,
      to: 9,
    });
  });

  it("treats bullets and tasks as different kinds", () => {
    expect(run("- a\n- [ ] b", 0, 10, "bulletList").value).toBe("- a\n- b");
  });

  it("keeps leading indentation and skips blank lines", () => {
    expect(run("  - [x] a", 0, 9, "bulletList").value).toBe("  - a");
    expect(run("  - [x] a", 0, 9, "taskList").value).toBe("  a");
    expect(run("a\n\nb", 0, 4, "bulletList").value).toBe("- a\n\n- b");
    expect(run("a\n\nb", 0, 4, "numberedList").value).toBe("1. a\n\n2. b");
  });

  it("shifts the caret by the prefix change", () => {
    expect(run("- item", 6, 6, "bulletList")).toEqual({
      value: "item",
      from: 4,
      to: 4,
    });
    expect(run("item", 2, 2, "bulletList")).toEqual({
      value: "- item",
      from: 4,
      to: 4,
    });
  });

  it("replaces headings and respects quote prefixes", () => {
    expect(applyAt("## a|", "bulletList")).toEqual({
      value: "- a",
      from: 3,
      to: 3,
    });
    expect(applyAt("> a|", "bulletList")).toEqual({
      value: "> - a",
      from: 5,
      to: 5,
    });
    expect(applyAt("> - a|", "bulletList")).toEqual({
      value: "> a",
      from: 3,
      to: 3,
    });
    expect(run("> - a\n> b", 0, 9, "bulletList").value).toBe("> - a\n> - b");
    expect(run("> - a\n> - b", 0, 11, "bulletList").value).toBe("> a\n> b");
  });

  it("inserts a marker on a single blank line with the caret after it", () => {
    expect(run("", 0, 0, "bulletList")).toEqual({
      value: "- ",
      from: 2,
      to: 2,
    });
    expect(run("", 0, 0, "numberedList")).toEqual({
      value: "1. ",
      from: 3,
      to: 3,
    });
    expect(run("", 0, 0, "taskList")).toEqual({
      value: "- [ ] ",
      from: 6,
      to: 6,
    });
    expect(run("a\n\nb", 2, 2, "bulletList")).toEqual({
      value: "a\n- \nb",
      from: 4,
      to: 4,
    });
  });
});

describe("quote action", () => {
  it("quotes every touched line, including blank ones", () => {
    expect(run("a\nb", 0, 3, "quote")).toEqual({
      value: "> a\n> b",
      from: 0,
      to: 7,
    });
    expect(run("a\n\nb", 0, 4, "quote").value).toBe("> a\n>\n> b");
  });

  it("quotes a single blank line with a trailing space", () => {
    expect(applyAt("|", "quote")).toEqual({
      value: "> ",
      from: 2,
      to: 2,
    });
    expect(run("a\n\nb", 2, 2, "quote")).toEqual({
      value: "a\n> \nb",
      from: 4,
      to: 4,
    });
  });

  it("removes one level when all lines are quoted", () => {
    expect(run("> a\n> b", 0, 7, "quote")).toEqual({
      value: "a\nb",
      from: 0,
      to: 3,
    });
    expect(run("> > a", 0, 5, "quote").value).toBe("> a");
  });

  it("adds a level to all lines when only some are quoted", () => {
    expect(run("> a\nb", 0, 5, "quote").value).toBe("> > a\n> b");
  });

  it("shifts the caret by the quote prefix change", () => {
    expect(run("a", 0, 0, "quote")).toEqual({
      value: "> a",
      from: 2,
      to: 2,
    });
    expect(run("> a", 3, 3, "quote")).toEqual({
      value: "a",
      from: 1,
      to: 1,
    });
  });
});

describe("code block action", () => {
  it("wraps the touched lines and selects the content", () => {
    expect(run("hello", 0, 5, "codeBlock")).toEqual({
      value: "```\nhello\n```",
      from: 4,
      to: 9,
    });
    expect(run("a\nb", 0, 3, "codeBlock")).toEqual({
      value: "```\na\nb\n```",
      from: 4,
      to: 7,
    });
  });

  it("keeps the caret shifted for an empty selection on a non-empty line", () => {
    expect(run("hello", 2, 2, "codeBlock")).toEqual({
      value: "```\nhello\n```",
      from: 6,
      to: 6,
    });
  });

  it("opens an empty block on a blank line", () => {
    expect(run("", 0, 0, "codeBlock")).toEqual({
      value: "```\n\n```",
      from: 4,
      to: 4,
    });
    expect(run("a\n\nb", 2, 2, "codeBlock")).toEqual({
      value: "a\n```\n\n```\nb",
      from: 6,
      to: 6,
    });
  });

  it("uses a longer fence when the content contains triple backticks", () => {
    const result = run("a\n```\nb", 0, 7, "codeBlock");
    expect(result.value).toBe("````\na\n```\nb\n````");
    expect(result.from).toBe(5);
    expect(result.to).toBe(12);
  });

  it("removes fences when the touched lines sit directly between them", () => {
    expect(run("```\ncode\n```", 4, 8, "codeBlock")).toEqual({
      value: "code",
      from: 0,
      to: 4,
    });
  });

  it("removes fences when the selected lines include them", () => {
    expect(run("```\ncode\n```", 0, 12, "codeBlock")).toEqual({
      value: "code",
      from: 0,
      to: 4,
    });
    expect(run("a\n```\ncode\n```\nb", 3, 11, "codeBlock")).toEqual({
      value: "a\ncode\nb",
      from: 2,
      to: 6,
    });
  });

  it("keeps the caret inside the content when removing fences", () => {
    expect(run("```\ncode\n```", 6, 6, "codeBlock")).toEqual({
      value: "code",
      from: 2,
      to: 2,
    });
  });

  it("removes fences from anywhere inside a block", () => {
    expect(applyAt("```\nx\ny|\nz\n```", "codeBlock")).toEqual({
      value: "x\ny\nz",
      from: 3,
      to: 3,
    });
    expect(applyAt("~~~\nco|de\n~~~", "codeBlock")).toEqual({
      value: "code",
      from: 2,
      to: 2,
    });
  });

  it("wraps a line between two blocks without touching either block", () => {
    const result = applyAt("```\na\n```\nmid|\n```\nb\n```", "codeBlock");
    expect(result.value).toBe("```\na\n```\n```\nmid\n```\n```\nb\n```");
    expect(result.from).toBe(17);
    expect(result.to).toBe(17);
  });

  it("treats an unclosed opening fence as not a block", () => {
    expect(applyAt("```\nx|", "codeBlock")).toEqual({
      value: "```\n```\nx\n```",
      from: 9,
      to: 9,
    });
  });

  it("uses CRLF line endings when inserting fences", () => {
    expect(run("a\r\nb", 0, 4, "codeBlock")).toEqual({
      value: "```\r\na\r\nb\r\n```",
      from: 5,
      to: 9,
    });
  });
});
