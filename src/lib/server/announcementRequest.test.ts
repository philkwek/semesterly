import { describe, expect, it } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import { parseAnnouncementRequest } from "./announcementRequest";

const VALID = {
  announcement: {
    title: "Lab 4 deadline change",
    message: "The Lab 4 deadline is moved to 18 Feb 23:59.",
    postedAt: "2027-02-01T10:00:00+08:00",
  },
  moduleCode: "CS2040S",
  tasks: [
    {
      id: "task-1",
      title: "CS2040S Lab 4: BSTs",
      kind: "lab",
      due: "2027-02-11T23:59:00+08:00",
    },
    { id: "task-2", title: "Problem Set 3", kind: "assignment", due: null },
  ],
  semester: {
    name: "AY26/27 Sem 2",
    school: "NUS",
    startDate: "2027-01-11",
    teachingWeeks: 13,
    recessAfterWeek: 6,
    hasReadingWeek: true,
    examWeeks: 2,
  },
  now: "2027-02-01T12:00:00+08:00",
};

describe("parseAnnouncementRequest", () => {
  it("accepts a valid request and returns only contract fields", () => {
    const result = parseAnnouncementRequest({ ...VALID, extra: "ignored" });
    expect(result).toEqual({ value: VALID });
  });

  it("trims the announcement title and module code", () => {
    const result = parseAnnouncementRequest({
      ...VALID,
      announcement: { ...VALID.announcement, title: "  Lab 4 change  " },
      moduleCode: "  CS2040S  ",
    });
    expect(result).toMatchObject({
      value: {
        announcement: { title: "Lab 4 change" },
        moduleCode: "CS2040S",
      },
    });
  });

  it("cuts long announcement messages to the limit", () => {
    const longMessage = "m".repeat(AI_LIMITS.announcementMaxChars + 500);
    const result = parseAnnouncementRequest({
      ...VALID,
      announcement: { ...VALID.announcement, message: longMessage },
    });
    expect(result).toMatchObject({
      value: {
        announcement: { message: "m".repeat(AI_LIMITS.announcementMaxChars) },
      },
    });
  });

  it("cuts the task list to the limit", () => {
    const many = Array.from({ length: AI_LIMITS.announcementMaxTasks + 10 }, (_, i) => ({
      id: `task-${i}`,
      title: `Task ${i}`,
      kind: "todo",
      due: null,
    }));
    const result = parseAnnouncementRequest({ ...VALID, tasks: many });
    expect("value" in result && result.value.tasks).toHaveLength(
      AI_LIMITS.announcementMaxTasks,
    );
  });

  it("defaults missing tasks to an empty list and drops malformed entries", () => {
    const missing = parseAnnouncementRequest({ ...VALID, tasks: undefined });
    expect("value" in missing && missing.value.tasks).toEqual([]);

    const result = parseAnnouncementRequest({
      ...VALID,
      tasks: [
        null,
        "nope",
        { id: 1, title: "Bad id", kind: "todo", due: null },
        { id: "  ", title: "Blank id", kind: "todo", due: null },
        { id: "t1", title: 5, kind: "todo", due: null },
        { id: "t2", title: "Bad kind", kind: "essay", due: null },
        { id: "t3", title: "Bad due", kind: "todo", due: "not a date" },
        { id: " t4 ", title: "  Good  ", kind: "quiz", due: "2027-02-11T23:59:00+08:00" },
        { id: "t5", title: "No due", kind: "todo" },
      ],
    });
    expect("value" in result && result.value.tasks).toEqual([
      { id: "t4", title: "Good", kind: "quiz", due: "2027-02-11T23:59:00+08:00" },
      { id: "t5", title: "No due", kind: "todo", due: null },
    ]);
  });

  it("allows a string or null module code and rejects other types", () => {
    expect(parseAnnouncementRequest({ ...VALID, moduleCode: null })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseAnnouncementRequest({ ...VALID, moduleCode: undefined })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseAnnouncementRequest({ ...VALID, moduleCode: "   " })).toMatchObject({
      value: { moduleCode: null },
    });
    expect(parseAnnouncementRequest({ ...VALID, moduleCode: 2040 })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("treats a missing or invalid semester as null", () => {
    expect(parseAnnouncementRequest({ ...VALID, semester: null })).toMatchObject({
      value: { semester: null },
    });
    expect(parseAnnouncementRequest({ ...VALID, semester: { name: "x" } })).toMatchObject({
      value: { semester: null },
    });
  });

  it("requires a valid announcement with title, message and postedAt", () => {
    expect(parseAnnouncementRequest({ ...VALID, announcement: undefined })).toMatchObject({
      error: "invalid_input",
    });
    expect(
      parseAnnouncementRequest({
        ...VALID,
        announcement: { ...VALID.announcement, title: "   " },
      }),
    ).toMatchObject({ error: "invalid_input" });
    expect(
      parseAnnouncementRequest({
        ...VALID,
        announcement: { ...VALID.announcement, message: 42 },
      }),
    ).toMatchObject({ error: "invalid_input" });
    expect(
      parseAnnouncementRequest({
        ...VALID,
        announcement: { ...VALID.announcement, postedAt: "not a date" },
      }),
    ).toMatchObject({ error: "invalid_input" });
  });

  it("requires a parseable now string", () => {
    expect(parseAnnouncementRequest({ ...VALID, now: "" })).toMatchObject({
      error: "invalid_input",
    });
    expect(parseAnnouncementRequest({ ...VALID, now: undefined })).toMatchObject({
      error: "invalid_input",
    });
  });

  it("rejects non-object bodies", () => {
    expect(parseAnnouncementRequest(null)).toMatchObject({ error: "invalid_input" });
    expect(parseAnnouncementRequest("announcement")).toMatchObject({
      error: "invalid_input",
    });
    expect(parseAnnouncementRequest([])).toMatchObject({ error: "invalid_input" });
  });
});
