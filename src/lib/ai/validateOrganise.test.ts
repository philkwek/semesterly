import { describe, expect, it } from "vitest";
import type { OrganiseRequest } from "@/lib/ai/contract";
import { validateOrganiseResponse } from "./validateOrganise";

const REQ: OrganiseRequest = {
  title: "Heap basics",
  body: "alpha beta gamma\nheap operations",
};

describe("validateOrganiseResponse", () => {
  it("accepts markdown with the same words, order or layout changed", () => {
    const markdown = "## heap operations\n- gamma\n- alpha beta";
    expect(validateOrganiseResponse({ markdown }, REQ)).toEqual({ markdown });
  });

  it("accepts new headings and a table built from existing words", () => {
    const markdown =
      "# My title\n| alpha | beta |\n| --- | --- |\n| gamma | heap |\noperations";
    expect(validateOrganiseResponse({ markdown }, REQ)).toEqual({ markdown });
  });

  it("rejects badly shaped or blank replies", () => {
    for (const raw of [null, "markdown", 42, [], {}, { markdown: 3 }]) {
      expect(typeof validateOrganiseResponse(raw, REQ)).toBe("string");
    }
    expect(typeof validateOrganiseResponse({ markdown: "  \n " }, REQ)).toBe("string");
  });

  it("returns an error naming removed and added words", () => {
    const result = validateOrganiseResponse(
      { markdown: "alpha delta\nheap operations" },
      REQ,
    );
    expect(typeof result).toBe("string");
    const error = result as string;
    expect(error).toContain('Removed: "beta", "gamma".');
    expect(error).toContain('Added: "delta".');
    expect(error).toContain("Every word must match the note");
  });

  it("starts with a fixed sentence over 120 characters before listing words", () => {
    const req: OrganiseRequest = { title: "", body: "secretword keep" };
    const result = validateOrganiseResponse({ markdown: "keep" }, req);
    expect(typeof result).toBe("string");
    const error = result as string;
    expect(error.startsWith("The reply changed the note's words.")).toBe(true);
    const firstQuote = error.indexOf('"');
    expect(firstQuote).toBeGreaterThanOrEqual(120);
    expect(error.slice(0, 120)).not.toContain("secretword");
  });

  it("lists at most 20 words per side", () => {
    const many = Array.from({ length: 25 }, (_, i) => `a${i}`).join(" ");
    const req: OrganiseRequest = { title: "", body: `${many} keep` };
    const result = validateOrganiseResponse({ markdown: "keep" }, req);
    expect(typeof result).toBe("string");
    const error = result as string;
    expect(error).toContain('"a19"');
    expect(error).not.toContain('"a20"');
  });

  it("requires each fenced code block's content unchanged", () => {
    const req: OrganiseRequest = {
      title: "Code",
      body: "before\n```python\nif x:\n    y()\n```\nafter",
    };
    expect(
      validateOrganiseResponse(
        { markdown: "before\n```python\nif x:\n    y()\n```\nafter" },
        req,
      ),
    ).toEqual({
      markdown: "before\n```python\nif x:\n    y()\n```\nafter",
    });

    const changed = validateOrganiseResponse(
      { markdown: "before\n```python\nif x: y()\n```\nafter" },
      req,
    );
    expect(typeof changed).toBe("string");
    expect(changed as string).toContain("fenced code block");
  });

  it("normalises line endings when checking a code block", () => {
    const req: OrganiseRequest = {
      title: "",
      body: "```js\r\nconst x = 1\r\n```",
    };
    expect(
      validateOrganiseResponse({ markdown: "```js\nconst x = 1\n```" }, req),
    ).toEqual({ markdown: "```js\nconst x = 1\n```" });
  });
});
