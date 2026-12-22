import { describe, expect, it } from "vitest";
import type {
  AutomationRule,
  ClassSlot,
  Module,
  Semester,
  Task,
  Weekday,
} from "@/lib/types";
import {
  RULE_TEMPLATES,
  materializeAll,
  materializeRule,
  occurrenceKey,
  parseRuleSourceRef,
  renderTitle,
  ruleSourceRef,
  type RuleTemplate,
} from "@/lib/recurrence";
import { combineDateTime, parseISODate, toISODate } from "@/lib/dates";

const sem: Semester = {
  id: "sem-1",
  name: "AY26/27 Sem 2",
  school: "NUS",
  startDate: "2027-01-11", // Monday
  teachingWeeks: 13,
  recessAfterWeek: 6,
  hasReadingWeek: true,
  examWeeks: 2,
  acadYear: "2026-2027",
  semesterNo: 2,
  createdAt: "2026-12-01T00:00:00+08:00",
};

const mod: Module = {
  id: "mod-cs2040s",
  semesterId: sem.id,
  code: "CS2040S",
  name: "Data Structures and Algorithms",
  color: "blue",
  archived: false,
  createdAt: "2026-12-01T00:00:00+08:00",
};

const mod2: Module = {
  id: "mod-ma1521",
  semesterId: sem.id,
  code: "MA1521",
  name: "Calculus for Computing",
  color: "green",
  archived: false,
  createdAt: "2026-12-01T00:00:00+08:00",
};

const NOW = new Date("2027-01-01T09:00:00+08:00");

function makeRule(overrides: Partial<AutomationRule> = {}): AutomationRule {
  return {
    id: "rule-1",
    semesterId: sem.id,
    moduleId: mod.id,
    enabled: true,
    titleTemplate: "{code} Lecture {week}",
    kind: "lecture",
    priority: 3,
    notes: "Watch the recording",
    weeks: [1, 2],
    days: [1],
    dueTime: "23:59",
    excludedKeys: [],
    createdAt: "2026-12-20T00:00:00+08:00",
    updatedAt: "2026-12-20T00:00:00+08:00",
    ...overrides,
  };
}

describe("occurrence keys and source refs", () => {
  it("builds occurrence keys", () => {
    expect(occurrenceKey(3, 1)).toBe("w3:d1");
    expect(occurrenceKey(13, 7)).toBe("w13:d7");
  });

  it("round-trips rule source refs", () => {
    const key = occurrenceKey(3, 1);
    const ref = ruleSourceRef("rule-1", key);
    expect(ref).toBe("rule:rule-1:w3:d1");
    expect(parseRuleSourceRef(ref)).toEqual({ ruleId: "rule-1", key: "w3:d1" });
  });

  it("handles rule ids containing colons", () => {
    const ref = ruleSourceRef("abc:def", "w12:d5");
    expect(parseRuleSourceRef(ref)).toEqual({ ruleId: "abc:def", key: "w12:d5" });
  });

  it("rejects non-rule and malformed refs", () => {
    expect(parseRuleSourceRef("canvas:assignment:123")).toBeNull();
    expect(parseRuleSourceRef("rule:")).toBeNull();
    expect(parseRuleSourceRef("rule::w3:d1")).toBeNull();
    expect(parseRuleSourceRef("rule:rule-1:garbage")).toBeNull();
    expect(parseRuleSourceRef("rule:rule-1:w3")).toBeNull();
    expect(parseRuleSourceRef("")).toBeNull();
  });
});

describe("renderTitle", () => {
  it("replaces every token", () => {
    expect(
      renderTitle("{code} Task {week}.{n} ({date}) for {module}", {
        module: mod,
        week: 3,
        date: parseISODate("2027-01-15"),
        n: 2,
      }),
    ).toBe("CS2040S Task 3.2 (15 Jan) for CS2040S");
  });

  it("replaces {module}/{code} with empty string when module is null", () => {
    expect(
      renderTitle("{module} Lecture {week} recording", {
        module: null,
        week: 4,
        date: parseISODate("2027-02-01"),
        n: 1,
      }),
    ).toBe("Lecture 4 recording");
  });

  it("collapses extra spaces and trims", () => {
    expect(
      renderTitle("  {code}   Week  {week}  ", {
        module: mod,
        week: 1,
        date: parseISODate("2027-01-11"),
        n: 1,
      }),
    ).toBe("CS2040S Week 1");
    expect(
      renderTitle("{code}  Lecture", {
        module: null,
        week: 1,
        date: parseISODate("2027-01-11"),
        n: 1,
      }),
    ).toBe("Lecture");
  });

  it("leaves unknown tokens alone", () => {
    expect(
      renderTitle("{code} {unknown} {week}", {
        module: mod,
        week: 2,
        date: parseISODate("2027-01-18"),
        n: 1,
      }),
    ).toBe("CS2040S {unknown} 2");
  });
});

describe("materializeRule generation", () => {
  it("creates one task per (week, day), sorted by date, with all fields", () => {
    const rule = makeRule({
      titleTemplate: "{code} HW {week}.{n} ({date})",
      weeks: [2, 1],
      days: [5, 1] as Weekday[],
      kind: "assignment",
      priority: 2,
      notes: "Submit on Canvas",
      dueTime: "23:59",
    });

    const { toUpsert, toDelete } = materializeRule(rule, sem, mod, [], NOW);
    expect(toDelete).toEqual([]);
    expect(toUpsert).toHaveLength(4);

    // Sorted: w1 Mon (11 Jan), w1 Fri (15 Jan), w2 Mon (18 Jan), w2 Fri (22 Jan)
    expect(toUpsert.map((t) => toISODate(new Date(t.due as string)))).toEqual([
      "2027-01-11",
      "2027-01-15",
      "2027-01-18",
      "2027-01-22",
    ]);
    expect(toUpsert.map((t) => t.title)).toEqual([
      "CS2040S HW 1.1 (11 Jan)",
      "CS2040S HW 1.2 (15 Jan)",
      "CS2040S HW 2.3 (18 Jan)",
      "CS2040S HW 2.4 (22 Jan)",
    ]);
    expect(toUpsert.map((t) => t.sourceRef)).toEqual([
      "rule:rule-1:w1:d1",
      "rule:rule-1:w1:d5",
      "rule:rule-1:w2:d1",
      "rule:rule-1:w2:d5",
    ]);

    for (const task of toUpsert) {
      expect(task.id).toBeTruthy();
      expect(task.semesterId).toBe(sem.id);
      expect(task.moduleId).toBe(mod.id);
      expect(task.kind).toBe("assignment");
      expect(task.priority).toBe(2);
      expect(task.notes).toBe("Submit on Canvas");
      expect(task.status).toBe("todo");
      expect(task.allDay).toBe(false);
      expect(task.subtasks).toEqual([]);
      expect(task.source).toBe("automation");
      expect(task.createdAt).toBe(NOW.toISOString());
      expect(task.updatedAt).toBe(NOW.toISOString());
    }
    expect(toUpsert[0].due).toBe("2027-01-11T23:59:00+08:00");
    expect(toUpsert[1].due).toBe("2027-01-15T23:59:00+08:00");
  });

  it("accounts for recess week when computing due dates (week 7 starts 1 Mar)", () => {
    const rule = makeRule({ weeks: [6, 7], days: [1], titleTemplate: "{code} W{week}" });
    const { toUpsert } = materializeRule(rule, sem, mod, [], NOW);
    expect(toUpsert.map((t) => t.due)).toEqual([
      "2027-02-15T23:59:00+08:00",
      "2027-03-01T23:59:00+08:00",
    ]);
    expect(toUpsert.map((t) => t.title)).toEqual(["CS2040S W6", "CS2040S W7"]);
  });

  it("respects dueTime and null modules", () => {
    const rule = makeRule({ weeks: [1], days: [3], dueTime: "09:30", moduleId: null });
    const { toUpsert } = materializeRule(rule, sem, null, [], NOW);
    expect(toUpsert).toHaveLength(1);
    expect(toUpsert[0].due).toBe("2027-01-13T09:30:00+08:00");
    expect(toUpsert[0].moduleId).toBeNull();
    expect(toUpsert[0].title).toBe("Lecture 1");
  });

  it("skips weeks outside 1..teachingWeeks and invalid days", () => {
    const rule = makeRule({
      weeks: [0, 1, 13, 14, -2],
      days: [1, 8 as unknown as Weekday],
    });
    const { toUpsert } = materializeRule(rule, sem, mod, [], NOW);
    expect(toUpsert).toHaveLength(2);
    expect(toUpsert.map((t) => t.sourceRef)).toEqual([
      "rule:rule-1:w1:d1",
      "rule:rule-1:w13:d1",
    ]);
    expect(toUpsert[1].due).toBe("2027-04-12T23:59:00+08:00");
  });

  it("deduplicates repeated weeks/days", () => {
    const rule = makeRule({ weeks: [1, 1, 2], days: [1, 1] });
    const { toUpsert } = materializeRule(rule, sem, mod, [], NOW);
    expect(toUpsert).toHaveLength(2);
  });

  it("skips excluded occurrence keys", () => {
    const rule = makeRule({ weeks: [1, 2, 3], days: [1], excludedKeys: ["w1:d1", "w3:d1"] });
    const { toUpsert } = materializeRule(rule, sem, mod, [], NOW);
    expect(toUpsert.map((t) => t.sourceRef)).toEqual(["rule:rule-1:w2:d1"]);
    // {n} counts only generated occurrences
    expect(toUpsert[0].title).toBe("CS2040S Lecture 2");
  });

  it("returns nothing for a disabled rule (no creates, no deletes)", () => {
    const enabledRule = makeRule({ weeks: [1, 2], days: [1] });
    const first = materializeRule(enabledRule, sem, mod, [], NOW);
    const disabled = makeRule({ weeks: [1], days: [1], enabled: false });
    const result = materializeRule(disabled, sem, mod, first.toUpsert, new Date("2027-01-05T00:00:00+08:00"));
    expect(result.toUpsert).toEqual([]);
    expect(result.toDelete).toEqual([]);
  });
});

describe("materializeRule idempotency", () => {
  it("running twice yields no changes on the second run", () => {
    const rule = makeRule({
      weeks: [1, 2, 6, 7],
      days: [1, 3, 5] as Weekday[],
      titleTemplate: "{code} Task {week}-{n}",
      priority: 2,
      kind: "assignment",
    });
    const first = materializeRule(rule, sem, mod, [], NOW);
    expect(first.toUpsert).toHaveLength(12);
    expect(first.toDelete).toEqual([]);

    const later = new Date("2027-01-10T12:00:00+08:00");
    const second = materializeRule(rule, sem, mod, first.toUpsert, later);
    expect(second.toUpsert).toEqual([]);
    expect(second.toDelete).toEqual([]);

    const third = materializeRule(rule, sem, mod, first.toUpsert, later);
    expect(third).toEqual({ toUpsert: [], toDelete: [] });
  });

  it("does not treat user edits to status, focusDate, subtasks or notes as changes", () => {
    const rule = makeRule({ weeks: [1], days: [1] });
    const first = materializeRule(rule, sem, mod, [], NOW);
    const edited: Task = {
      ...first.toUpsert[0],
      status: "doing",
      focusDate: "2027-01-11",
      subtasks: [{ id: "s1", title: "Read chapter", done: true }],
      notes: "My own notes",
      reminder: { mode: "custom", items: [{ type: "at", at: "2027-01-10T09:00:00+08:00" }] },
    };
    const second = materializeRule(rule, sem, mod, [edited], new Date("2027-01-12T08:00:00+08:00"));
    expect(second.toUpsert).toEqual([]);
    expect(second.toDelete).toEqual([]);
  });
});

describe("materializeRule updating existing tasks", () => {
  it("updates rule-controlled fields when the rule changed, preserving user fields", () => {
    const rule = makeRule({ weeks: [1], days: [1], notes: "Rule notes" });
    const first = materializeRule(rule, sem, mod, [], NOW);
    const existing: Task = {
      ...first.toUpsert[0],
      status: "done",
      completedAt: "2027-01-10T10:00:00+08:00",
      focusDate: "2027-01-11",
      subtasks: [{ id: "st1", title: "Watch", done: true }],
      notes: "My edited notes",
      reminder: { mode: "custom", items: [{ type: "before", minutes: 45 }] },
    };

    const changedRule = makeRule({
      weeks: [1],
      days: [1],
      titleTemplate: "{code} Watch {week}",
      dueTime: "20:00",
      kind: "tutorial",
      priority: 1,
      moduleId: mod2.id,
    });
    const now2 = new Date("2027-01-11T08:00:00+08:00");
    const { toUpsert, toDelete } = materializeRule(changedRule, sem, mod2, [existing], now2);

    expect(toDelete).toEqual([]);
    expect(toUpsert).toHaveLength(1);
    const updated = toUpsert[0];
    expect(updated.id).toBe(existing.id);
    expect(updated.createdAt).toBe(existing.createdAt);
    expect(updated.status).toBe("done");
    expect(updated.completedAt).toBe(existing.completedAt);
    expect(updated.focusDate).toBe("2027-01-11");
    expect(updated.subtasks).toEqual(existing.subtasks);
    expect(updated.notes).toBe("My edited notes");
    expect(updated.reminder).toEqual({
      mode: "custom",
      items: [{ type: "before", minutes: 45 }],
    });
    expect(updated.title).toBe("MA1521 Watch 1");
    expect(updated.due).toBe("2027-01-11T20:00:00+08:00");
    expect(updated.kind).toBe("tutorial");
    expect(updated.priority).toBe(1);
    expect(updated.moduleId).toBe(mod2.id);
    expect(updated.updatedAt).toBe(now2.toISOString());
    expect(updated.sourceRef).toBe("rule:rule-1:w1:d1");
  });

  it("keeps user-edited fields while updating the others", () => {
    const first = materializeRule(makeRule({ weeks: [1] }), sem, mod, [], NOW);
    const existing: Task = {
      ...first.toUpsert[0],
      title: "My title",
      priority: 1,
      userEdited: ["title", "priority"],
    };
    const changedRule = makeRule({ weeks: [1], dueTime: "20:00", priority: 2 });
    const { toUpsert } = materializeRule(changedRule, sem, mod, [existing], NOW);
    expect(toUpsert).toHaveLength(1);
    expect(toUpsert[0].title).toBe("My title");
    expect(toUpsert[0].priority).toBe(1);
    expect(toUpsert[0].due).toBe("2027-01-11T20:00:00+08:00");
    expect(toUpsert[0].userEdited).toEqual(["title", "priority"]);
  });

  it("returns no upsert when only user-edited fields differ", () => {
    const rule = makeRule({ weeks: [1] });
    const first = materializeRule(rule, sem, mod, [], NOW);
    const existing: Task = {
      ...first.toUpsert[0],
      title: "My title",
      due: null,
      kind: "reading",
      priority: 1,
      moduleId: mod2.id,
      userEdited: ["title", "due", "kind", "priority", "moduleId"],
    };
    expect(materializeRule(rule, sem, mod, [existing], NOW).toUpsert).toEqual([]);
  });

  it("only includes changed tasks when several exist", () => {
    const rule = makeRule({ weeks: [1, 2], days: [1], titleTemplate: "{code} T{week}" });
    const first = materializeRule(rule, sem, mod, [], NOW);
    const changedRule = makeRule({
      weeks: [1, 2],
      days: [1],
      titleTemplate: "{code} T{week}",
      priority: 1,
    });
    const { toUpsert } = materializeRule(changedRule, sem, mod, first.toUpsert, NOW);
    expect(toUpsert.map((t) => t.sourceRef)).toEqual(["rule:rule-1:w1:d1", "rule:rule-1:w2:d1"]);
    expect(toUpsert.every((t) => t.priority === 1)).toBe(true);
    expect(toUpsert.map((t) => t.id)).toEqual(first.toUpsert.map((t) => t.id));
  });
});

describe("materializeRule shrinking / stale task deletion", () => {
  const baseRule = makeRule({ weeks: [1, 2, 3], days: [1], titleTemplate: "{code} Week {week}" });

  it("deletes future, not-done tasks whose occurrences no longer exist", () => {
    const first = materializeRule(baseRule, sem, mod, [], NOW);
    const tasks = first.toUpsert.map((t) =>
      t.sourceRef === "rule:rule-1:w2:d1" ? { ...t, status: "done" as const } : t,
    );
    const shrunk = makeRule({ weeks: [1], days: [1], titleTemplate: "{code} Week {week}" });
    const now = new Date("2027-01-20T12:00:00+08:00"); // after w1 due, before w2/w3

    const result = materializeRule(shrunk, sem, mod, tasks, now);
    // w1 still generated and unchanged; w2 stale but done; w3 stale, todo and due 25 Jan (future)
    expect(result.toUpsert).toEqual([]);
    expect(result.toDelete).toEqual([tasks[2].id]);
  });

  it("keeps stale tasks that are done, even if future", () => {
    const first = materializeRule(baseRule, sem, mod, [], NOW);
    const tasks = first.toUpsert.map((t) =>
      t.sourceRef === "rule:rule-1:w3:d1"
        ? { ...t, status: "done" as const, completedAt: "2027-01-05T00:00:00+08:00" }
        : t,
    );
    const shrunk = makeRule({ weeks: [1], days: [1], titleTemplate: "{code} Week {week}" });
    const now = new Date("2027-01-20T12:00:00+08:00");

    const result = materializeRule(shrunk, sem, mod, tasks, now);
    // w2 is stale, todo, but due 18 Jan (past) -> kept; w3 done -> kept
    expect(result.toDelete).toEqual([]);
  });

  it("keeps stale tasks whose due date is in the past", () => {
    const first = materializeRule(baseRule, sem, mod, [], NOW);
    const shrunk = makeRule({ weeks: [2], days: [1], titleTemplate: "{code} Week {week}" });
    const now = new Date("2027-01-20T12:00:00+08:00");

    const result = materializeRule(shrunk, sem, mod, first.toUpsert, now);
    // w1 due 11 Jan (past) kept; w2 generated (existing, unchanged); w3 due 25 Jan (future) deleted
    expect(result.toDelete).toEqual([first.toUpsert[2].id]);
  });

  it("deletes stale tasks due exactly now (>= now)", () => {
    const first = materializeRule(makeRule({ weeks: [1, 2], days: [1] }), sem, mod, [], NOW);
    const shrunk = makeRule({ weeks: [1], days: [1] });
    const exactlyDue = new Date("2027-01-18T23:59:00+08:00");
    const result = materializeRule(shrunk, sem, mod, first.toUpsert, exactlyDue);
    expect(result.toDelete).toEqual([first.toUpsert[1].id]);
  });

  it("keeps history once time has passed", () => {
    const first = materializeRule(baseRule, sem, mod, [], NOW);
    const shrunk = makeRule({ weeks: [1], days: [1], titleTemplate: "{code} Week {week}" });
    const now = new Date("2027-01-26T00:00:00+08:00"); // after week 3 due
    const result = materializeRule(shrunk, sem, mod, first.toUpsert, now);
    expect(result.toDelete).toEqual([]);
  });

  it("deletes stale tasks when days are removed but keeps excluded keys out of generation", () => {
    const first = materializeRule(
      makeRule({ weeks: [1], days: [1, 3, 5] }),
      sem,
      mod,
      [],
      NOW,
    );
    const shrunk = makeRule({ weeks: [1], days: [1], excludedKeys: ["w1:d3"] });
    const now = new Date("2027-01-01T09:00:00+08:00");
    const result = materializeRule(shrunk, sem, mod, first.toUpsert, now);
    // w1:d3 excluded -> also stale; both w1:d3 and w1:d5 should be deleted (future, todo)
    expect(result.toDelete.sort()).toEqual([first.toUpsert[1].id, first.toUpsert[2].id].sort());
  });

  it("never deletes tasks belonging to other rules or other sources", () => {
    const first = materializeRule(baseRule, sem, mod, [], NOW);
    const otherRuleTask: Task = {
      ...first.toUpsert[2],
      id: "other-rule-task",
      sourceRef: "rule:rule-2:w3:d1",
    };
    const manualTask: Task = {
      ...first.toUpsert[2],
      id: "manual-task",
      source: "manual",
      sourceRef: null,
    };
    const canvasTask: Task = {
      ...first.toUpsert[2],
      id: "canvas-task",
      source: "canvas",
      sourceRef: "canvas:assignment:5",
    };
    const shrunk = makeRule({ weeks: [], days: [1], titleTemplate: "{code} Week {week}" });
    const result = materializeRule(shrunk, sem, mod, [otherRuleTask, manualTask, canvasTask], new Date("2027-01-20T12:00:00+08:00"));
    expect(result.toDelete).toEqual([]);
    expect(result.toUpsert).toEqual([]);
  });
});

describe("materializeAll", () => {
  it("combines all rules and skips rules with a missing semester", () => {
    const ruleA = makeRule({ id: "rule-a", weeks: [1], days: [1], moduleId: mod.id });
    const ruleB = makeRule({
      id: "rule-b",
      weeks: [1],
      days: [2],
      moduleId: mod2.id,
      titleTemplate: "{code} Tut {week}",
      kind: "tutorial",
    });
    const orphan = makeRule({ id: "rule-orphan", semesterId: "missing-sem", weeks: [1], days: [1] });
    const disabled = makeRule({ id: "rule-off", enabled: false, weeks: [1], days: [1] });

    const result = materializeAll([ruleA, orphan, ruleB, disabled], [sem], [mod, mod2], [], NOW);
    expect(result.toDelete).toEqual([]);
    expect(result.toUpsert).toHaveLength(2);
    expect(result.toUpsert.map((t) => t.sourceRef).sort()).toEqual([
      "rule:rule-a:w1:d1",
      "rule:rule-b:w1:d2",
    ]);
    expect(result.toUpsert.find((t) => t.sourceRef === "rule:rule-a:w1:d1")?.title).toBe("CS2040S Lecture 1");
    expect(result.toUpsert.find((t) => t.sourceRef === "rule:rule-b:w1:d2")?.title).toBe("MA1521 Tut 1");
    expect(result.toUpsert.find((t) => t.sourceRef === "rule:rule-b:w1:d2")?.moduleId).toBe(mod2.id);
  });

  it("handles a rule whose module is missing/null", () => {
    const rule = makeRule({ id: "rule-null", moduleId: null });
    const result = materializeAll([rule], [sem], [mod], [], NOW);
    expect(result.toUpsert).toHaveLength(2);
    expect(result.toUpsert[0].moduleId).toBeNull();
    expect(result.toUpsert[0].title).toBe("Lecture 1");
  });

  it("is idempotent when fed its own output", () => {
    const rules = [
      makeRule({ id: "rule-a", weeks: [1, 2], days: [1, 3] }),
      makeRule({ id: "rule-b", weeks: [2], days: [5], moduleId: mod2.id, kind: "quiz" }),
    ];
    const first = materializeAll(rules, [sem], [mod, mod2], [], NOW);
    expect(first.toUpsert).toHaveLength(5);
    const second = materializeAll(rules, [sem], [mod, mod2], first.toUpsert, NOW);
    expect(second).toEqual({ toUpsert: [], toDelete: [] });
  });

  it("combines deletes from multiple rules without duplicates", () => {
    const ruleA = makeRule({ id: "rule-a", weeks: [1], days: [1] });
    const ruleB = makeRule({ id: "rule-b", weeks: [1], days: [2], moduleId: mod2.id });
    const initial = materializeAll([ruleA, ruleB], [sem], [mod, mod2], [], NOW);
    const shrunkA = makeRule({ id: "rule-a", weeks: [], days: [1] });
    const shrunkB = makeRule({ id: "rule-b", weeks: [], days: [2], moduleId: mod2.id });
    const result = materializeAll([shrunkA, shrunkB], [sem], [mod, mod2], initial.toUpsert, NOW);
    expect(result.toUpsert).toEqual([]);
    expect(result.toDelete).toHaveLength(2);
    expect(new Set(result.toDelete).size).toBe(2);
  });
});

describe("RULE_TEMPLATES", () => {
  function getTemplate(label: string): RuleTemplate {
    const template = RULE_TEMPLATES.find((t) => t.label === label);
    if (!template) throw new Error(`Template not found: ${label}`);
    return template;
  }

  const lectureSlot: ClassSlot = {
    id: "slot-lec",
    semesterId: sem.id,
    moduleId: mod.id,
    lessonType: "Lecture",
    classNo: "1",
    day: 1, // Monday
    start: "10:00",
    end: "12:00",
    venue: "I3-AUD",
    weeks: [1, 2, 3],
    source: "nusmods",
    createdAt: "2026-12-20T00:00:00+08:00",
  };

  const tutorialSlot: ClassSlot = {
    id: "slot-tut",
    semesterId: sem.id,
    moduleId: mod.id,
    lessonType: "Tutorial",
    classNo: "05",
    day: 3, // Wednesday
    start: "09:00",
    end: "10:00",
    venue: "COM1-0203",
    weeks: [2, 3, 4],
    source: "nusmods",
    createdAt: "2026-12-20T00:00:00+08:00",
  };

  it("exposes all six common templates with unique ids", () => {
    expect(RULE_TEMPLATES.map((t) => t.label)).toEqual([
      "Watch lecture recording",
      "Prepare tutorial",
      "Weekly problem set",
      "Weekly lab",
      "Weekly reading",
      "Weekly quiz",
    ]);
    expect(new Set(RULE_TEMPLATES.map((t) => t.id)).size).toBe(6);
    for (const t of RULE_TEMPLATES) {
      expect(t.description.length).toBeGreaterThan(0);
      expect(typeof t.build).toBe("function");
    }
  });

  it("lecture recording: due the day after the lecture slot at 23:59", () => {
    const t = getTemplate("Watch lecture recording");
    const built = t.build(mod, lectureSlot);
    expect(built.kind).toBe("lecture");
    expect(built.titleTemplate).toBe("{code} Lecture {week} recording");
    expect(built.days).toEqual([2]); // Tuesday
    expect(built.weeks).toEqual([1, 2, 3]);
    expect(built.dueTime).toBe("23:59");
    expect(built.moduleId).toBe(mod.id);
    expect(built.classSlotId).toBe(lectureSlot.id);
  });

  it("lecture recording wraps Sunday to Monday and falls back to defaults", () => {
    const t = getTemplate("Watch lecture recording");
    const sundaySlot: ClassSlot = { ...lectureSlot, day: 7 };
    expect(t.build(mod, sundaySlot).days).toEqual([1]);

    const noSlot = t.build(mod);
    expect(noSlot.days).toEqual([1]);
    expect(noSlot.weeks).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(noSlot.dueTime).toBe("23:59");
    expect(noSlot.kind).toBe("lecture");
    expect(noSlot.classSlotId).toBeNull();
  });

  it("prepare tutorial: due at slot start on the tutorial day, weeks 2..13 by default", () => {
    const t = getTemplate("Prepare tutorial");
    const built = t.build(mod, tutorialSlot);
    expect(built.kind).toBe("tutorial");
    expect(built.titleTemplate).toBe("{code} Tutorial {week} prep");
    expect(built.days).toEqual([3]);
    expect(built.weeks).toEqual([2, 3, 4]);
    expect(built.dueTime).toBe("09:00");

    const noSlot = t.build(mod);
    expect(noSlot.days).toEqual([1]);
    expect(noSlot.weeks).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(noSlot.dueTime).toBe("23:59");
    expect(noSlot.kind).toBe("tutorial");
  });

  it("weekly templates have expected kinds and Mon/weeks 1-13/23:59 defaults", () => {
    const expected: Array<[string, string]> = [
      ["Weekly problem set", "assignment"],
      ["Weekly lab", "lab"],
      ["Weekly reading", "reading"],
      ["Weekly quiz", "quiz"],
    ];
    const allWeeks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

    for (const [label, kind] of expected) {
      const t = getTemplate(label);
      const noSlot = t.build(mod);
      expect(noSlot.kind).toBe(kind);
      expect(noSlot.days).toEqual([1]);
      expect(noSlot.weeks).toEqual(allWeeks);
      expect(noSlot.dueTime).toBe("23:59");
      expect(noSlot.titleTemplate).toContain("{code}");
      expect(noSlot.titleTemplate).toContain("{week}");

      const withSlot = t.build(mod2, tutorialSlot);
      expect(withSlot.kind).toBe(kind);
      expect(withSlot.days).toEqual([3]);
      // slot weeks are used (sorted, deduplicated)
      expect(withSlot.weeks).toEqual([2, 3, 4]);
      expect(withSlot.dueTime).toBe("23:59");
      expect(withSlot.moduleId).toBe(mod2.id);
      expect(withSlot.classSlotId).toBe(tutorialSlot.id);
    }
  });

  it("templates with no module still build", () => {
    const t = getTemplate("Weekly quiz");
    const built = t.build(null);
    expect(built.moduleId).toBeNull();
    expect(built.kind).toBe("quiz");
  });

  it("a built template can be completed into a rule and materialised", () => {
    const partial = getTemplate("Weekly problem set").build(mod, tutorialSlot);
    const rule: AutomationRule = {
      id: "rule-tpl",
      semesterId: sem.id,
      moduleId: mod.id,
      enabled: true,
      titleTemplate: "{code} Problem Set {week}",
      kind: "assignment",
      priority: 3,
      notes: "",
      weeks: [2, 3, 4],
      days: [3],
      dueTime: "23:59",
      excludedKeys: [],
      createdAt: "2026-12-20T00:00:00+08:00",
      updatedAt: "2026-12-20T00:00:00+08:00",
      ...partial,
    };
    const { toUpsert } = materializeRule(rule, sem, mod, [], NOW);
    expect(toUpsert).toHaveLength(3);
    expect(toUpsert[0].title).toBe("CS2040S Problem Set 2");
    expect(toUpsert[0].kind).toBe("assignment");
    // Week 2 Wednesday = 2027-01-20
    expect(toUpsert[0].due).toBe(combineDateTime("2027-01-20", "23:59"));
    expect(toUpsert[1].title).toBe("CS2040S Problem Set 3");
    expect(toUpsert[1].due).toBe(combineDateTime("2027-01-27", "23:59"));
    expect(toUpsert[2].title).toBe("CS2040S Problem Set 4");
    expect(toUpsert[2].due).toBe(combineDateTime("2027-02-03", "23:59"));
  });
});

describe("materializeRule backfill", () => {
  it("does not create occurrences already due before the rule was created", async () => {
    const { materializeRule } = await import("./recurrence");
    const sem = {
      id: "s", name: "S", school: "NUS" as const, startDate: "2027-01-11", teachingWeeks: 13,
      recessAfterWeek: 6, hasReadingWeek: true, examWeeks: 2, createdAt: "2026-12-01T00:00:00+08:00",
    };
    const rule = {
      id: "r", semesterId: "s", moduleId: null, enabled: true, titleTemplate: "W{week}", kind: "todo" as const,
      priority: 3 as const, notes: "", weeks: [1, 2, 3, 4, 5], days: [1 as const], dueTime: "23:59",
      excludedKeys: [], createdAt: "2027-01-27T10:00:00+08:00", updatedAt: "2027-01-27T10:00:00+08:00",
    };
    // Week 3 Monday is 25 Jan 2027, before creation (27 Jan) -> skipped. Weeks 4,5 created.
    const { toUpsert } = materializeRule(rule, sem, null, [], new Date("2027-01-27T10:00:00+08:00"));
    expect(toUpsert.map((t) => t.title)).toEqual(["W4", "W5"]);
  });
});

describe("materializeRule backfill after an edit", () => {
  const lateNow = new Date("2027-02-03T09:00:00+08:00");

  it("creates nothing before today, whatever createdAt says", () => {
    for (const createdAt of ["2026-12-20T00:00:00+08:00", "not a date"]) {
      const { toUpsert } = materializeRule(makeRule({ createdAt, weeks: [1, 2, 3, 4, 5, 6] }), sem, mod, [], lateNow);
      expect(toUpsert.length).toBeGreaterThan(0);
      for (const task of toUpsert) {
        expect(Date.parse(task.due!)).toBeGreaterThanOrEqual(Date.parse("2027-02-03T00:00:00+08:00"));
      }
    }
  });
});
