import { describe, expect, it } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import { parseSimilarRequest } from "./similarRequest";

const VALID = {
  moduleCode: "CS2040S",
  items: [
    {
      id: "item-1",
      title: "Graph algorithms homework",
      kind: "assignment",
      due: "2027-02-19T23:59:00+08:00",
    },
    { id: "item-2", title: "Lab 4", kind: "lab", due: null },
  ],
  tasks: [
    {
      id: "task-1",
      title: "PS3: Dijkstra",
      kind: "assignment",
      due: "2027-02-19T23:59:00+08:00",
    },
    { id: "task-2", title: "Problem Set 4", kind: "assignment", due: null },
  ],
};

describe("parseSimilarRequest", () => {
  it("accepts a valid request and returns only contract fields", () => {
    const result = parseSimilarRequest({ ...VALID, extra: "ignored" });
    expect(result).toEqual({ value: VALID });
  });

  it("trims module code, ids and titles", () => {
    const result = parseSimilarRequest({
      ...VALID,
      moduleCode: "  CS2040S  ",
      items: [{ ...VALID.items[0], id: "  item-1  ", title: "  Graph algorithms  " }],
      tasks: [{ ...VALID.tasks[0], id: "  task-1  ", title: "  PS3  " }],
    });
    expect(result).toMatchObject({
      value: {
        moduleCode: "CS2040S",
        items: [{ id: "item-1", title: "Graph algorithms" }],
        tasks: [{ id: "task-1", title: "PS3" }],
      },
    });
  });

  it("cuts items and tasks to their limits", () => {
    const items = Array.from({ length: AI_LIMITS.similarMaxItems + 10 }, (_, i) => ({
      id: `item-${i}`,
      title: `Item ${i}`,
      kind: "todo",
      due: null,
    }));
    const tasks = Array.from({ length: AI_LIMITS.similarMaxTasks + 10 }, (_, i) => ({
      id: `task-${i}`,
      title: `Task ${i}`,
      kind: "todo",
      due: null,
    }));
    const result = parseSimilarRequest({ ...VALID, items, tasks });
    expect("value" in result && result.value.items).toHaveLength(AI_LIMITS.similarMaxItems);
    expect("value" in result && result.value.tasks).toHaveLength(AI_LIMITS.similarMaxTasks);
  });

  it("drops malformed entries and defaults a missing due to null", () => {
    const result = parseSimilarRequest({
      ...VALID,
      items: [
        null,
        "nope",
        { id: 1, title: "Bad id", kind: "todo", due: null },
        { id: "  ", title: "Blank id", kind: "todo", due: null },
        { id: "i1", title: 5, kind: "todo", due: null },
        { id: "i2", title: "Bad kind", kind: "essay", due: null },
        { id: "i3", title: "Bad due", kind: "todo", due: "not a date" },
        { id: " i4 ", title: "  Good  ", kind: "quiz", due: "2027-02-11T23:59:00+08:00" },
        { id: "i5", title: "No due", kind: "todo" },
      ],
      tasks: [
        { id: "t1", title: "Task one", kind: "assignment" },
      ],
    });
    expect(result).toMatchObject({
      value: {
        items: [
          { id: "i4", title: "Good", kind: "quiz", due: "2027-02-11T23:59:00+08:00" },
          { id: "i5", title: "No due", kind: "todo", due: null },
        ],
        tasks: [{ id: "t1", title: "Task one", kind: "assignment", due: null }],
      },
    });
  });

  it("requires at least one valid item and one valid task", () => {
    expect(parseSimilarRequest({ ...VALID, items: [] })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseSimilarRequest({ ...VALID, items: undefined })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseSimilarRequest({ ...VALID, items: [{ id: "i1" }] })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseSimilarRequest({ ...VALID, tasks: [] })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseSimilarRequest({ ...VALID, tasks: undefined })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("allows a string or null module code and rejects other types", () => {
    expect(parseSimilarRequest({ ...VALID, moduleCode: null })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseSimilarRequest({ ...VALID, moduleCode: undefined })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseSimilarRequest({ ...VALID, moduleCode: "   " })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseSimilarRequest({ ...VALID, moduleCode: 2040 })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("rejects non-object bodies", () => {
    expect(parseSimilarRequest(null)).toMatchObject({ error: "invalid_input" });
    expect(parseSimilarRequest("similar")).toMatchObject({ error: "invalid_input" });
    expect(parseSimilarRequest([])).toMatchObject({ error: "invalid_input" });
  });
});
