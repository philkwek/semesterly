import { describe, expect, it } from "vitest";
import type { SimilarAiRequest } from "@/lib/ai/contract";
import { validateSimilarResponse } from "./validateSimilar";

const REQ: SimilarAiRequest = {
  moduleCode: "CS2040S",
  items: [
    { id: "item-1", title: "Problem Set 4", kind: "assignment", due: null },
    { id: "item-2", title: "Graph algorithms homework", kind: "assignment", due: null },
    { id: "item-3", title: "Lab 4", kind: "lab", due: null },
  ],
  tasks: [
    { id: "task-1", title: "Problem Set 3", kind: "assignment", due: null },
    { id: "task-2", title: "PS3: Dijkstra", kind: "assignment", due: null },
    { id: "task-3", title: "Review session", kind: "todo", due: null },
    { id: "task-4", title: "Graph algorithms homework", kind: "assignment", due: null },
  ],
};

describe("validateSimilarResponse", () => {
  it("maps item and task labels back to their real ids", () => {
    expect(
      validateSimilarResponse({ matches: [{ item: "i2", task: "t4" }] }, REQ),
    ).toEqual({
      matches: [{ itemId: "item-2", taskId: "task-4" }],
    });
  });

  it("accepts a bare array of matches", () => {
    expect(validateSimilarResponse([{ item: "i2", task: "t3" }], REQ)).toEqual({
      matches: [{ itemId: "item-2", taskId: "task-3" }],
    });
  });

  it("drops matches with unknown labels or missing fields", () => {
    const result = validateSimilarResponse(
      {
        matches: [
          { item: "i9", task: "t1" },
          { item: "i2", task: "t9" },
          { item: "i2" },
          { task: "t4" },
          null,
          "nope",
          { item: " i2 ", task: " t4 " },
        ],
      },
      REQ,
    );
    expect(result).toEqual({ matches: [{ itemId: "item-2", taskId: "task-4" }] });
  });

  it("keeps only the first match per item", () => {
    const result = validateSimilarResponse(
      {
        matches: [
          { item: "i2", task: "t3" },
          { item: "i2", task: "t4" },
          { item: "i3", task: "t3" },
        ],
      },
      REQ,
    );
    expect(result).toEqual({
      matches: [
        { itemId: "item-2", taskId: "task-3" },
        { itemId: "item-3", taskId: "task-3" },
      ],
    });
  });

  it("drops a pair whose title numbers conflict", () => {
    expect(
      validateSimilarResponse({ matches: [{ item: "i1", task: "t1" }] }, REQ),
    ).toEqual({ matches: [] });
    expect(
      validateSimilarResponse({ matches: [{ item: "i1", task: "t2" }] }, REQ),
    ).toEqual({ matches: [] });
    // Both numbers are 4, so the pair survives.
    expect(
      validateSimilarResponse(
        { matches: [{ item: "i3", task: "t1" }] },
        { ...REQ, tasks: [{ ...REQ.tasks[0], id: "task-3", title: "Lab 4 report" }] },
      ),
    ).toEqual({ matches: [{ itemId: "item-3", taskId: "task-3" }] });
  });

  it("lets a later valid match win after a conflicting one for the same item", () => {
    const result = validateSimilarResponse(
      {
        matches: [
          { item: "i1", task: "t1" },
          { item: "i1", task: "t3" },
        ],
      },
      REQ,
    );
    expect(result).toEqual({ matches: [{ itemId: "item-1", taskId: "task-3" }] });
  });

  it("treats missing matches as an empty list", () => {
    expect(validateSimilarResponse({}, REQ)).toEqual({ matches: [] });
  });

  it("returns an error string for a badly shaped response", () => {
    expect(typeof validateSimilarResponse(null, REQ)).toBe("string");
    expect(typeof validateSimilarResponse("matches", REQ)).toBe("string");
    expect(typeof validateSimilarResponse(42, REQ)).toBe("string");
    expect(typeof validateSimilarResponse({ matches: "nope" }, REQ)).toBe("string");
  });
});
