import { describe, expect, it } from "vitest";
import type { NewTask } from "@/data/contract";
import { planSourcedTask } from "@/lib/ai/sourcedTask";

const NOW = "2027-01-15T10:00:00.000Z";
const input: NewTask = {
  semesterId: "sem-1",
  moduleId: "mod-a",
  title: "Problem Set 1",
  notes: "",
  kind: "assignment",
  status: "todo",
  priority: 2,
  due: "2027-02-01T23:59:00+08:00",
  allDay: true,
  subtasks: [],
  source: "manual",
  sourceRef: "ai:outline:mod-a:problem-set-1",
};

describe("planSourcedTask", () => {
  const first = planSourcedTask(input, [], NOW)!;

  it("uses an id from the sourceRef", () => {
    expect(first.id).toBe("ai_outline_mod-a_problem-set-1");
  });

  it("returns the saved task untouched on a retry", () => {
    const saved = { ...first, status: "done" as const };
    expect(planSourcedTask(input, [saved], NOW)).toBe(saved);
  });

  it("never overwrites a task the user edited", () => {
    expect(planSourcedTask(input, [{ ...first, title: "Mine" }], NOW)).toBeNull();
  });
});
