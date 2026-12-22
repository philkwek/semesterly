import { describe, expect, it } from "vitest";
import { applyFormat, type FormatAction } from "./markdownFormat";

/** `|` marks the caret, `{` and `}` mark a selection. */
function parse(marked: string) {
  const caret = marked.indexOf("|");
  if (caret >= 0) {
    return { value: marked.replace("|", ""), from: caret, to: caret };
  }
  const from = marked.indexOf("{");
  const to = marked.lastIndexOf("}");
  return {
    value: marked.slice(0, from) + marked.slice(from + 1, to) + marked.slice(to + 1),
    from,
    to: to - 1,
  };
}

function show({ value, from, to }: { value: string; from: number; to: number }) {
  if (from === to) return `${value.slice(0, from)}|${value.slice(from)}`;
  return `${value.slice(0, from)}{${value.slice(from, to)}}${value.slice(to)}`;
}

const CASES: Record<string, [FormatAction, string, string][]> = {
  "empty marker pairs": [
    ["bold", "|", "**|**"],
    ["bold", "**|**", "|"],
    ["italic", "**|**", "***|***"],
    ["italic", "***|***", "**|**"],
    ["bold", "***|***", "*|*"],
    ["bold", "*|*", "***|***"],
  ],
  "inside an existing span": [
    ["bold", "**he|llo**", "he|llo"],
    ["bold", "**hello wo|rld**", "hello wo|rld"],
    ["bold", "**a {b c} d**", "a {b c} d"],
    ["italic", "**hello wo|rld**", "**hello *wo|rld***"],
    ["italic", "*a b|c d*", "a b|c d"],
    ["bold", "***a b|c d***", "*a b|c d*"],
    ["strikethrough", "~~a b|c~~", "a b|c"],
    ["code", "`a b|c`", "a b|c"],
  ],
  "next to other spans": [
    ["bold", "**a** b|b **c**", "**a** **b|b** **c**"],
    ["italic", "2 * x|y * 3", "2 * *x|y* * 3"],
    ["italic", "`a*b` x|y `c*d`", "`a*b` *x|y* `c*d`"],
    ["italic", "snake_ca|se_x", "snake_*ca|se*_x"],
    ["bold", "{**a** b **c**}", "**{a b c}**"],
  ],
  "headings, lists and quotes": [
    ["heading1", "- it|em", "# it|em"],
    ["heading2", "- [x] a|", "## a|"],
    ["bulletList", "## a|", "- a|"],
    ["bulletList", "> a|", "> - a|"],
    ["bulletList", "> - a|", "> a|"],
    ["heading1", "> a|", "> # a|"],
    ["numberedList", "  - a|", "  1. a|"],
    ["numberedList", "{> a\n> b}", "{> 1. a\n> 2. b}"],
    ["quote", "|", "> |"],
    ["quote", "{a\n\nb}", "{> a\n>\n> b}"],
    ["quote", "> a|", "a|"],
  ],
  "code blocks": [
    ["codeBlock", "|", "```\n|\n```"],
    ["codeBlock", "```\nx\ny|\nz\n```", "x\ny|\nz"],
    [
      "codeBlock",
      "```\na\n```\nmid|\n```\nb\n```",
      "```\na\n```\n```\nmid|\n```\n```\nb\n```",
    ],
    ["codeBlock", "~~~\nx|\n~~~", "x|"],
  ],
};

for (const [group, cases] of Object.entries(CASES)) {
  describe(`applyFormat: ${group}`, () => {
    it.each(cases)("%s: %j gives %j", (action, before, after) => {
      const { value, from, to } = parse(before);
      expect(show(applyFormat(value, from, to, action))).toBe(after);
    });
  });
}
