import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownView } from "./MarkdownView";
import { toggleTaskAtOffset } from "./markdownTasks";

function renderedTaskOffsets(source: string): number[] {
  const html = renderToStaticMarkup(
    createElement(MarkdownView, {
      source,
      onToggleTask: () => {},
    }),
  );
  const offsets: number[] = [];
  const pattern = /data-task-offset="(\d+)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    offsets.push(Number.parseInt(match[1], 10));
  }
  return offsets;
}

function toggleRendered(source: string, index: number): string {
  const offsets = renderedTaskOffsets(source);
  return toggleTaskAtOffset(source, offsets[index]);
}

describe("toggleTaskAtOffset", () => {
  it("flips unchecked and checked items with each list marker", () => {
    expect(toggleTaskAtOffset("- [ ] a", 0)).toBe("- [x] a");
    expect(toggleTaskAtOffset("- [x] a", 0)).toBe("- [ ] a");
    expect(toggleTaskAtOffset("* [X] a", 0)).toBe("* [ ] a");
    expect(toggleTaskAtOffset("+ [x] a", 0)).toBe("+ [ ] a");
    expect(toggleTaskAtOffset("1. [ ] a", 0)).toBe("1. [x] a");
    expect(toggleTaskAtOffset("12) [x] a", 0)).toBe("12) [ ] a");
  });

  it("toggles only the item at the given offset", () => {
    const source = "- [ ] one\n- [x] two\n- [ ] three";
    expect(toggleTaskAtOffset(source, 0)).toBe("- [x] one\n- [x] two\n- [ ] three");
    expect(toggleTaskAtOffset(source, 10)).toBe("- [ ] one\n- [ ] two\n- [ ] three");
    expect(toggleTaskAtOffset(source, 20)).toBe("- [ ] one\n- [x] two\n- [x] three");
  });

  it("returns the source unchanged when no task marker is at the offset", () => {
    const source = "- [ ] one\n- [x] two";
    expect(toggleTaskAtOffset(source, -1)).toBe(source);
    expect(toggleTaskAtOffset(source, 1.5)).toBe(source);
    expect(toggleTaskAtOffset(source, 999)).toBe(source);
    expect(toggleTaskAtOffset("no tasks here", 0)).toBe("no tasks here");
    expect(toggleTaskAtOffset("- [ ] one", 2)).toBe("- [ ] one");
    expect(toggleTaskAtOffset("- one", 0)).toBe("- one");
    expect(toggleTaskAtOffset("- [ ]missing", 0)).toBe("- [ ]missing");
  });
});

describe("rendered task offsets", () => {
  it("skips an empty task item that remark-gfm does not render as a checkbox", () => {
    const source = "- [ ]\n- [ ] real";
    const offsets = renderedTaskOffsets(source);
    expect(offsets).toEqual([6]);
    expect(toggleRendered(source, 0)).toBe("- [ ]\n- [x] real");
    expect(renderedTaskOffsets("- [ ]")).toEqual([]);
  });

  it("matches nested task items", () => {
    const source = [
      "- parent",
      "  - [ ] nested",
      "    - [x] deeper",
    ].join("\n");

    expect(renderedTaskOffsets(source)).toHaveLength(2);
    expect(toggleRendered(source, 0)).toBe(
      ["- parent", "  - [x] nested", "    - [x] deeper"].join("\n"),
    );
    expect(toggleRendered(source, 1)).toBe(
      ["- parent", "  - [ ] nested", "    - [ ] deeper"].join("\n"),
    );
  });

  it("matches task items inside blockquotes", () => {
    const source = [
      "> - [ ] quoted",
      "> > 1. [ ] deep quote",
    ].join("\n");

    expect(renderedTaskOffsets(source)).toHaveLength(2);
    expect(toggleRendered(source, 0)).toBe(
      ["> - [x] quoted", "> > 1. [ ] deep quote"].join("\n"),
    );
    expect(toggleRendered(source, 1)).toBe(
      ["> - [ ] quoted", "> > 1. [x] deep quote"].join("\n"),
    );
  });

  it("ignores fenced code blocks with backticks and tildes", () => {
    const source = [
      "```md",
      "- [ ] inside backticks",
      "```",
      "- [ ] real one",
      "~~~~",
      "- [x] inside tildes",
      "~~~~",
      "- [ ] real two",
    ].join("\n");

    expect(renderedTaskOffsets(source)).toHaveLength(2);
    expect(toggleRendered(source, 0)).toBe(
      [
        "```md",
        "- [ ] inside backticks",
        "```",
        "- [x] real one",
        "~~~~",
        "- [x] inside tildes",
        "~~~~",
        "- [ ] real two",
      ].join("\n"),
    );
    expect(toggleRendered(source, 1)).toBe(
      [
        "```md",
        "- [ ] inside backticks",
        "```",
        "- [ ] real one",
        "~~~~",
        "- [x] inside tildes",
        "~~~~",
        "- [x] real two",
      ].join("\n"),
    );
  });

  it("ignores fenced code blocks inside blockquotes", () => {
    const source = [
      "> ```",
      "> - [ ] in quote code",
      "> ```",
      "> - [ ] in quote",
    ].join("\n");

    expect(renderedTaskOffsets(source)).toHaveLength(1);
    expect(toggleRendered(source, 0)).toBe(
      [
        "> ```",
        "> - [ ] in quote code",
        "> ```",
        "> - [x] in quote",
      ].join("\n"),
    );
  });

  it("matches numbered lists", () => {
    const source = ["1. [ ] first", "2) [x] second", "- [ ] third"].join("\n");

    expect(renderedTaskOffsets(source)).toHaveLength(3);
    expect(toggleRendered(source, 0)).toBe(
      ["1. [x] first", "2) [x] second", "- [ ] third"].join("\n"),
    );
    expect(toggleRendered(source, 1)).toBe(
      ["1. [ ] first", "2) [ ] second", "- [ ] third"].join("\n"),
    );
    expect(toggleRendered(source, 2)).toBe(
      ["1. [ ] first", "2) [x] second", "- [x] third"].join("\n"),
    );
  });

  it("preserves CRLF line endings", () => {
    const source = "- [ ] one\r\n- [x] two\r\n> - [ ] three\r\n";

    expect(renderedTaskOffsets(source)).toHaveLength(3);
    expect(toggleRendered(source, 0)).toBe(
      "- [x] one\r\n- [x] two\r\n> - [ ] three\r\n",
    );
    expect(toggleRendered(source, 1)).toBe(
      "- [ ] one\r\n- [ ] two\r\n> - [ ] three\r\n",
    );
    expect(toggleRendered(source, 2)).toBe(
      "- [ ] one\r\n- [x] two\r\n> - [x] three\r\n",
    );
  });

  it("ignores things that only look like task items", () => {
    const source = [
      "- [] not a checkbox",
      "- [ ]missing space",
      "[ ] bare",
      "  indented paragraph [ ]",
      "- [ ] real",
    ].join("\n");

    expect(renderedTaskOffsets(source)).toHaveLength(1);
    expect(toggleRendered(source, 0)).toBe(
      [
        "- [] not a checkbox",
        "- [ ]missing space",
        "[ ] bare",
        "  indented paragraph [ ]",
        "- [x] real",
      ].join("\n"),
    );
  });

  it("skips top level indented code blocks but keeps nested tasks", () => {
    const source = "    - [ ] indented code\n- [ ] real\n- parent\n    - [ ] child";

    expect(renderedTaskOffsets(source)).toHaveLength(2);
    expect(toggleRendered(source, 0)).toBe(
      "    - [ ] indented code\n- [x] real\n- parent\n    - [ ] child",
    );
    expect(toggleRendered(source, 1)).toBe(
      "    - [ ] indented code\n- [ ] real\n- parent\n    - [x] child",
    );
  });

  it("matches a task item at end of input with no trailing newline", () => {
    const source = "- [ ] last";
    expect(toggleRendered(source, 0)).toBe("- [x] last");
  });
});
