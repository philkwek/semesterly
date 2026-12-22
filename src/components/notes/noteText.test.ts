import { describe, expect, it } from "vitest";
import { noteExcerpt } from "./noteText";

describe("noteExcerpt", () => {
  it("strips markdown syntax into one plain line", () => {
    const body = [
      "## Topics to revise",
      "",
      "- **AVL trees**: rotation cases",
      "- [x] Read [the notes](https://example.com) and `code`",
      "> quoted _line_",
      "~~old~~",
    ].join("\n");

    expect(noteExcerpt(body)).toBe(
      "Topics to revise AVL trees: rotation cases Read the notes and code quoted line old",
    );
  });

  it("removes fenced code delimiters and keeps code text", () => {
    const body = ["```ts", "const answer = 42", "```"].join("\n");
    expect(noteExcerpt(body)).toBe("const answer = 42");
  });

  it("removes table separators and turns cell pipes into spaces", () => {
    const body = ["| Key | Value |", "| --- | --- |", "| a | b |"].join("\n");
    expect(noteExcerpt(body)).toBe("Key Value a b");
  });

  it("keeps readable image alt text and escaped characters", () => {
    expect(noteExcerpt("![Diagram](image.png) \\*not bold\\*")).toBe(
      "Diagram *not bold*",
    );
  });

  it("preserves underscores inside words", () => {
    expect(noteExcerpt("use snake_case_names here")).toBe("use snake_case_names here");
  });

  it("truncates long text at a word boundary with an ellipsis", () => {
    const excerpt = noteExcerpt("one two three four five six", 16);
    expect(excerpt).toBe("one two three…");
    expect(excerpt.length).toBeLessThanOrEqual(17);
  });

  it("returns an empty string for empty or blank bodies", () => {
    expect(noteExcerpt("")).toBe("");
    expect(noteExcerpt("   \n\n  ")).toBe("");
    expect(noteExcerpt("anything", 0)).toBe("");
  });
});
