import { describe, expect, it } from "vitest";
import { noteWordDiff } from "./noteWords";

function expectNoDiff(source: string, result: string): void {
  expect(noteWordDiff(source, result)).toEqual({ added: [], removed: [] });
}

describe("noteWordDiff", () => {
  it("ignores order and layout changes", () => {
    expectNoDiff("one two\nthree four\nfive", "five\ntwo one\nfour three");
    expectNoDiff("one two\nthree four", "- one two\n  - three four");
    expectNoDiff("one two\nthree four", "1. one two\n   2) three four");
    expectNoDiff("first\nsecond", "1. second\n2. first");
    expectNoDiff("note", ">   note");
    expectNoDiff("note", ">> note");
    expectNoDiff("alpha beta", "**alpha** beta");
    expectNoDiff("alpha beta", "__alpha__ beta");
    expectNoDiff("alpha beta", "*alpha* beta");
    expectNoDiff("alpha beta", "_alpha_ beta");
    expectNoDiff("alpha beta", "~~alpha~~ beta");
    expectNoDiff("alpha beta", "`alpha` beta");
    expectNoDiff("alpha beta", "***alpha*** beta");
    expectNoDiff("alpha beta", "___alpha___ beta");
  });

  it("turns CRLF and CR into LF", () => {
    expectNoDiff("alpha\r\nbeta\rgamma", "gamma\nbeta\nalpha");
  });

  it("ignores trailing commas, semicolons, colons and full stops only", () => {
    expectNoDiff("alpha, beta; gamma: delta.", "delta alpha gamma beta");
    expect(noteWordDiff("hello", "hello!")).toEqual({
      added: ["hello!"],
      removed: ["hello"],
    });
  });

  it("keeps a lone star or underscore", () => {
    expectNoDiff("a * b", "a * b");
    expectNoDiff("snake_case value", "value snake_case");
    expect(noteWordDiff("a * b", "a b")).toEqual({ added: [], removed: ["*"] });
    expect(noteWordDiff("snake_case", "snakecase")).toEqual({
      added: ["snakecase"],
      removed: ["snake_case"],
    });
  });

  it("ignores divider lines", () => {
    expect(noteWordDiff("a\nb", "a\n\n---\n\nb\n\n* * *")).toEqual({ added: [], removed: [] });
    expect(noteWordDiff("a -- b", "a b").removed).toEqual(["--"]);
  });

  it("allows making a table from existing words", () => {
    expectNoDiff(
      "name value\na 1\nb 2",
      "| name | value |\n| --- | --- |\n| a | 1 |\n| b | 2 |",
    );
    expectNoDiff(
      "left right\none two",
      "left | right\n:--- | ---:\none | two",
    );
  });

  it("allows making a heading from a whole source line", () => {
    expectNoDiff("Heap basics\npush and pop", "# Heap basics\npush and pop");
    expectNoDiff("Heap basics\npush and pop", "## Heap basics\npush and pop");
    expectNoDiff("Heap basics\npush and pop", "### **Heap** basics\npush and pop");
  });

  it("lets a heading stand in for a label or line, ignoring capitals", () => {
    const none = { added: [], removed: [] };
    expect(noteWordDiff("sorting: bubble is slow", "## Sorting\n- bubble is slow")).toEqual(none);
    expect(noteWordDiff("graphs wk8\nBFS queue", "## Graphs Wk8\n- BFS queue")).toEqual(none);
    // Part of a line, or a word from the middle of one, is still a loss.
    expect(noteWordDiff("graphs wk8\nBFS queue", "## Graphs\n- BFS queue").removed).toEqual(["graphs", "wk8"]);
    expect(noteWordDiff("we like sorting: yes", "## Sorting\nwe like yes").removed).toEqual(["sorting"]);
    // Body text must keep its capitals.
    expect(noteWordDiff("sorting: x", "Sorting: x").removed).toEqual(["sorting"]);
  });

  it("allows new headings and a new title", () => {
    expectNoDiff(
      "Heap basics\npush and pop",
      "# My revision notes\n## Heap basics\npush and pop",
    );
    expectNoDiff(
      "Heap basics\npush and pop",
      "# Revision\n## Heap basics\npush and pop",
    );
  });

  it("does not let a new heading hide a word dropped from a sentence", () => {
    expect(
      noteWordDiff(
        "heap operations are fast\ntrees",
        "## Heap basics\noperations are fast\ntrees",
      ),
    ).toEqual({ added: [], removed: ["heap"] });
  });

  it("reports a note's own heading being dropped", () => {
    expect(noteWordDiff("# Heap basics\npush and pop", "push and pop")).toEqual({
      added: [],
      removed: ["Heap", "basics"],
    });
  });

  it("treats a long new heading as smuggled text", () => {
    const longHeading = "# one two three four five six seven eight nine ten eleven";
    expect(noteWordDiff("keep this", `${longHeading}\nkeep this`)).toEqual({
      added: [
        "one",
        "two",
        "three",
        "four",
        "five",
        "six",
        "seven",
        "eight",
        "nine",
        "ten",
        "eleven",
      ],
      removed: [],
    });
  });

  it("keeps a fence language name but drops fence markers", () => {
    expectNoDiff("```js\nconst x = 1\n```", "js\nconst x = 1");
    expect(noteWordDiff("```js\nconst x = 1\n```", "```ts\nconst x = 1\n```")).toEqual({
      added: ["ts"],
      removed: ["js"],
    });
  });

  it("does not treat a comment inside a code fence as a heading", () => {
    expectNoDiff("```python\n# comment\nx = 1\n```", "```python\n# comment\nx = 1\n```");
    expect(
      noteWordDiff("```python\nx = 1\n```", "```python\n# comment\nx = 1\n```"),
    ).toEqual({ added: ["comment"], removed: [] });
  });

  it("keeps checkbox state as one word", () => {
    expectNoDiff("- [ ] revise", "1) [ ] revise");
    expect(noteWordDiff("- [ ] revise", "- [x] revise")).toEqual({
      added: ["[x]"],
      removed: ["[ ]"],
    });
  });

  it("reports one word added, dropped or repeated", () => {
    expect(noteWordDiff("alpha beta", "alpha beta gamma")).toEqual({
      added: ["gamma"],
      removed: [],
    });
    expect(noteWordDiff("alpha beta gamma", "alpha beta")).toEqual({
      added: [],
      removed: ["gamma"],
    });
    expect(noteWordDiff("alpha beta", "alpha alpha beta")).toEqual({
      added: ["alpha"],
      removed: [],
    });
  });

  it("reports corrections, capitals, expansions, numbers and URLs", () => {
    expect(noteWordDiff("teh note", "the note")).toEqual({
      added: ["the"],
      removed: ["teh"],
    });
    expect(noteWordDiff("Heap", "heap")).toEqual({
      added: ["heap"],
      removed: ["Heap"],
    });
    expect(noteWordDiff("w/ notes", "with notes")).toEqual({
      added: ["with"],
      removed: ["w/"],
    });
    expect(noteWordDiff("week 4", "week 5")).toEqual({
      added: ["5"],
      removed: ["4"],
    });
    expect(
      noteWordDiff("see https://example.com/a", "see https://example.com/b"),
    ).toEqual({
      added: ["https://example.com/b"],
      removed: ["https://example.com/a"],
    });
  });

  it("keeps links and [unclear] as words", () => {
    expectNoDiff(
      "see [unclear] at https://example.com/a.",
      "at https://example.com/a [unclear] see",
    );
    expect(noteWordDiff("[unclear]", "[clear]")).toEqual({
      added: ["[clear]"],
      removed: ["[unclear]"],
    });
  });
});
