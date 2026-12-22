import { describe, expect, it } from "vitest";
import { buildDemoData } from "./demoSeed";
import { padId } from "@/lib/notes";
import { materializeAll } from "@/lib/recurrence";
import { getAcademicWeek } from "@/lib/academic";
import { idFromSourceRef } from "@/lib/id";
import { createTaskMatcher } from "@/lib/taskMatch";

const NOW = new Date("2026-12-16T10:00:00+08:00");

describe("buildDemoData", () => {
  it("builds one in-progress semester with modules, slots, rules and varied tasks", () => {
    const data = buildDemoData(NOW);
    expect(data.semesters).toHaveLength(1);
    const sem = data.semesters[0];
    expect(data.settings.activeSemesterId).toBe(sem.id);
    expect(data.settings.onboarded).toBe(true);

    // Today lands inside a teaching week (week 4).
    expect(getAcademicWeek(sem, NOW)).toEqual({ kind: "teaching", week: 4 });

    const moduleIds = new Set(data.modules.map((m) => m.id));
    expect(moduleIds.size).toBe(5);
    expect(data.slots.length).toBeGreaterThan(5);
    expect(data.rules.length).toBeGreaterThan(0);

    for (const slot of data.slots) {
      expect(moduleIds.has(slot.moduleId)).toBe(true);
      expect(slot.semesterId).toBe(sem.id);
    }
    for (const task of data.tasks) {
      expect(task.semesterId).toBe(sem.id);
      if (task.moduleId) expect(moduleIds.has(task.moduleId)).toBe(true);
    }

    expect(data.tasks.some((t) => t.status === "todo" && t.due && new Date(t.due) < NOW)).toBe(true);
    expect(data.tasks.some((t) => t.status === "done")).toBe(true);
    expect(data.tasks.some((t) => t.kind === "exam")).toBe(true);
    expect(data.tasks.some((t) => t.focusDate === "2026-12-16")).toBe(true);
    expect(data.tasks.some((t) => t.source === "automation")).toBe(true);
    expect(data.tasks.some((t) => t.source === "canvas")).toBe(true);
    for (const task of data.tasks) {
      expect(task).not.toHaveProperty("url");
    }
  });

  it("seeds one pad and markdown notes linked to demo tasks", () => {
    const data = buildDemoData(NOW);
    const sem = data.semesters[0];
    const moduleIds = new Set(data.modules.map((m) => m.id));
    const taskIds = new Set(data.tasks.map((t) => t.id));

    const pads = data.notes.filter((n) => n.kind === "pad");
    expect(pads).toHaveLength(1);
    expect(pads[0].id).toBe(padId(pads[0].moduleId));
    expect(pads[0].title).toBe("");
    expect(pads[0].week).toBeNull();
    expect(pads[0].taskIds).toEqual([]);
    expect(data.notes.filter((n) => n.kind === "note").length).toBeGreaterThanOrEqual(2);
    expect(
      data.notes.some(
        (n) => n.kind === "note" && n.taskIds.some((id) => taskIds.has(id)),
      ),
    ).toBe(true);

    for (const note of data.notes) {
      expect(note.semesterId).toBe(sem.id);
      expect(moduleIds.has(note.moduleId)).toBe(true);
      expect(note.body.length).toBeGreaterThan(0);
    }
  });

  it("seeds pending Canvas items for the semester, matching only the expected task", () => {
    const data = buildDemoData(NOW);
    const sem = data.semesters[0];
    const moduleIds = new Set(data.modules.map((m) => m.id));
    expect(data.canvasPending).toHaveLength(6);
    for (const item of data.canvasPending) {
      expect(item.semesterId).toBe(sem.id);
      expect(item.moduleId && moduleIds.has(item.moduleId)).toBe(true);
      expect(item.id).toBe(idFromSourceRef(item.ref));
    }
    const match = createTaskMatcher(data.tasks);
    expect(match(data.canvasPending[0]).map((t) => t.id)).toEqual(["demo-task-ma1521-ps3"]);
    for (const item of data.canvasPending.slice(1)) {
      expect(match(item)).toEqual([]);
    }
  });

  it("seeded automation tasks are stable under the runtime materialiser", () => {
    const data = buildDemoData(NOW);
    const seededAutomation = data.tasks.filter((t) => t.source === "automation");
    expect(seededAutomation.length).toBeGreaterThan(0);

    const { toUpsert, toDelete } = materializeAll(
      data.rules,
      data.semesters,
      data.modules,
      data.tasks,
      NOW,
    );
    const seededIds = new Set(seededAutomation.map((t) => t.id));
    expect(toDelete).toHaveLength(0);
    expect(toUpsert.some((t) => seededIds.has(t.id))).toBe(false);
  });
});
