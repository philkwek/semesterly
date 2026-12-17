import { describe, expect, it } from "vitest";
import { validateAnnouncementResponse } from "./validateAnnouncement";

const ALLOWED = new Set(["task-1", "task-2"]);

describe("validateAnnouncementResponse", () => {
  it("accepts an update for a listed task", () => {
    expect(
      validateAnnouncementResponse(
        {
          changes: [
            {
              type: "update",
              taskId: "task-1",
              newDate: { type: "absolute", date: "2027-02-18", time: "23:59" },
              reason: "Deadline extended",
              quote: "The Lab 4 deadline is moved to 18 Feb 23:59.",
            },
          ],
        },
        ALLOWED,
      ),
    ).toEqual({
      changes: [
        {
          type: "update",
          taskId: "task-1",
          newDate: { type: "absolute", date: "2027-02-18", time: "23:59" },
          reason: "Deadline extended",
          quote: "The Lab 4 deadline is moved to 18 Feb 23:59.",
        },
      ],
    });
  });

  it("accepts a create change with a valid kind and date", () => {
    expect(
      validateAnnouncementResponse(
        {
          changes: [
            {
              type: "create",
              title: "Midterm Quiz",
              kind: "quiz",
              date: { type: "teachingWeek", week: 7, day: 5, time: "10:00" },
              quote: "There will be a midterm quiz in Week 7 Friday at 10:00.",
            },
          ],
        },
        ALLOWED,
      ),
    ).toEqual({
      changes: [
        {
          type: "create",
          title: "Midterm Quiz",
          kind: "quiz",
          date: { type: "teachingWeek", week: 7, day: 5, time: "10:00" },
          quote: "There will be a midterm quiz in Week 7 Friday at 10:00.",
        },
      ],
    });
  });

  it("accepts a bare array of changes", () => {
    const result = validateAnnouncementResponse(
      [
        {
          type: "update",
          taskId: "task-2",
          newDate: { type: "absolute", date: "2027-03-01" },
          reason: "Moved",
          quote: "Moved to 1 Mar.",
        },
      ],
      ALLOWED,
    );
    expect(result).toEqual({
      changes: [
        {
          type: "update",
          taskId: "task-2",
          newDate: { type: "absolute", date: "2027-03-01" },
          reason: "Moved",
          quote: "Moved to 1 Mar.",
        },
      ],
    });
  });

  it("drops an update whose taskId is not in the allowed set", () => {
    const result = validateAnnouncementResponse(
      {
        changes: [
          {
            type: "update",
            taskId: "unknown-task",
            newDate: { type: "absolute", date: "2027-02-18" },
            reason: "Extended",
            quote: "Extended.",
          },
          {
            type: "update",
            taskId: "task-1",
            newDate: { type: "absolute", date: "2027-02-19" },
            reason: "Extended",
            quote: "Extended again.",
          },
        ],
      },
      ALLOWED,
    );
    expect(result).toEqual({
      changes: [
        {
          type: "update",
          taskId: "task-1",
          newDate: { type: "absolute", date: "2027-02-19" },
          reason: "Extended",
          quote: "Extended again.",
        },
      ],
    });
  });

  it("drops updates with an invalid or unknown newDate", () => {
    const result = validateAnnouncementResponse(
      {
        changes: [
          {
            type: "update",
            taskId: "task-1",
            newDate: { type: "unknown" },
            reason: "Extended",
            quote: "q",
          },
          {
            type: "update",
            taskId: "task-2",
            newDate: { type: "absolute", date: "2027-13-40" },
            reason: "Extended",
            quote: "q",
          },
          {
            type: "update",
            taskId: "task-2",
            newDate: { type: "relative", days: 2 },
            reason: "Extended",
            quote: "q",
          },
        ],
      },
      ALLOWED,
    );
    expect(result).toEqual({
      changes: [
        {
          type: "update",
          taskId: "task-2",
          newDate: { type: "relative", days: 2 },
          reason: "Extended",
          quote: "q",
        },
      ],
    });
  });

  it("trims reason to 80 chars and quote to 200 chars", () => {
    const result = validateAnnouncementResponse(
      {
        changes: [
          {
            type: "update",
            taskId: "task-1",
            newDate: { type: "absolute", date: "2027-02-18" },
            reason: `  ${"r".repeat(120)}  `,
            quote: `  ${"q".repeat(300)}  `,
          },
        ],
      },
      ALLOWED,
    );
    expect(result).toEqual({
      changes: [
        {
          type: "update",
          taskId: "task-1",
          newDate: { type: "absolute", date: "2027-02-18" },
          reason: "r".repeat(80),
          quote: "q".repeat(200),
        },
      ],
    });
  });

  it("drops creates without a valid title or date and coerces kind", () => {
    const result = validateAnnouncementResponse(
      {
        changes: [
          { type: "create", title: "   ", kind: "quiz", date: { type: "relative", days: 1 }, quote: "q" },
          { type: "create", title: "Bad date", kind: "quiz", date: { type: "unknown" }, quote: "q" },
          { type: "create", title: 42, kind: "quiz", date: { type: "relative", days: 1 }, quote: "q" },
          {
            type: "create",
            title: `  ${"T".repeat(120)}  `,
            kind: "not-a-kind",
            date: { type: "relative", days: 3 },
            quote: "q",
          },
          {
            type: "create",
            title: "Lab 5",
            kind: "LAB",
            date: { type: "absolute", date: "2027-03-10" },
            quote: "q",
          },
        ],
      },
      ALLOWED,
    );
    expect(result).toEqual({
      changes: [
        {
          type: "create",
          title: "T".repeat(80),
          kind: "todo",
          date: { type: "relative", days: 3 },
          quote: "q",
        },
        {
          type: "create",
          title: "Lab 5",
          kind: "lab",
          date: { type: "absolute", date: "2027-03-10" },
          quote: "q",
        },
      ],
    });
  });

  it("drops unknown change types and non-object entries", () => {
    const result = validateAnnouncementResponse(
      {
        changes: [
          null,
          "nope",
          { type: "delete", taskId: "task-1" },
          { type: "update", taskId: "task-1" },
        ],
      },
      ALLOWED,
    );
    expect(result).toEqual({ changes: [] });
  });

  it("treats missing changes as an empty list", () => {
    expect(validateAnnouncementResponse({}, ALLOWED)).toEqual({ changes: [] });
  });

  it("keeps at most 5 valid changes", () => {
    const rawChanges = Array.from({ length: 8 }, (_, i) => ({
      type: "create",
      title: `Item ${i + 1}`,
      kind: "todo",
      date: { type: "relative", days: i + 1 },
      quote: "q",
    }));
    const result = validateAnnouncementResponse({ changes: rawChanges }, ALLOWED);
    expect(typeof result).not.toBe("string");
    const changes = (result as { changes: { title: string }[] }).changes;
    expect(changes).toHaveLength(5);
    expect(changes[4].title).toBe("Item 5");
  });

  it("returns an error string for a badly shaped response", () => {
    expect(typeof validateAnnouncementResponse(null, ALLOWED)).toBe("string");
    expect(typeof validateAnnouncementResponse("changes", ALLOWED)).toBe("string");
    expect(typeof validateAnnouncementResponse(42, ALLOWED)).toBe("string");
    expect(typeof validateAnnouncementResponse({ changes: "nope" }, ALLOWED)).toBe("string");
  });
});
