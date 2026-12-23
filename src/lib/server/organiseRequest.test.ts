import { describe, expect, it } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import { parseOrganiseRequest } from "./organiseRequest";

const VALID = {
  title: "Heap basics",
  body: "heap operations: push, pop\n\nuse a heap to sort",
};

describe("parseOrganiseRequest", () => {
  it("accepts a valid request and returns only contract fields", () => {
    expect(parseOrganiseRequest({ ...VALID, extra: "ignored" })).toEqual({ value: VALID });
  });

  it("allows a blank title", () => {
    expect(parseOrganiseRequest({ title: "", body: "Some note" })).toEqual({
      value: { title: "", body: "Some note" },
    });
    expect(parseOrganiseRequest({ title: "   ", body: "Some note" })).toEqual({
      value: { title: "", body: "Some note" },
    });
  });

  it("cleans the title to one line of at most 200 characters", () => {
    const result = parseOrganiseRequest({
      title: "  My\nTitle  ",
      body: "Some note",
    });
    expect(result).toMatchObject({ value: { title: "My Title" } });

    const longTitle = parseOrganiseRequest({
      title: "T".repeat(250),
      body: "Some note",
    });
    expect("value" in longTitle && longTitle.value.title).toHaveLength(200);
  });

  it("never trims or cuts the body", () => {
    const body = "  line one\r\nline two  \n";
    expect(parseOrganiseRequest({ title: "Title", body })).toEqual({
      value: { title: "Title", body },
    });
  });

  it("rejects a non-string title", () => {
    for (const title of [undefined, null, 42, [], {}]) {
      expect(parseOrganiseRequest({ title, body: "Some note" })).toMatchObject({
        error: "invalid_input",
      });
    }
  });

  it("rejects missing, non-string or blank bodies", () => {
    for (const body of [undefined, null, 42, [], "", "  \n\t "]) {
      expect(parseOrganiseRequest({ title: "Title", body })).toMatchObject({
        error: "invalid_input",
      });
    }
  });

  it("rejects bodies over organiseMaxChars as too_large", () => {
    const exact = "a".repeat(AI_LIMITS.organiseMaxChars);
    expect(parseOrganiseRequest({ title: "Title", body: exact })).toEqual({
      value: { title: "Title", body: exact },
    });
    expect(
      parseOrganiseRequest({ title: "Title", body: `${exact}a` }),
    ).toMatchObject({ error: "too_large" });
  });

  it("rejects non-object bodies", () => {
    expect(parseOrganiseRequest(null)).toMatchObject({ error: "invalid_input" });
    expect(parseOrganiseRequest("note")).toMatchObject({ error: "invalid_input" });
    expect(parseOrganiseRequest([])).toMatchObject({ error: "invalid_input" });
  });
});
