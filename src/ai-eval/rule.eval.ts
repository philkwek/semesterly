// Live automation-rule eval: runs real plain-English rule prompts through the
// gateway, builds rule drafts against a fixed timetable and checks the
// resulting days, weeks, due times and modules.

import { afterAll, describe, it } from "vitest";
import type {
  RuleAiRequest,
  RuleAiResult,
  RuleClassSlotContext,
} from "@/lib/ai/contract";
import { chatJson } from "@/lib/server/llm";
import { ruleMessages } from "@/lib/server/rulePrompt";
import { validateRuleAiResult } from "@/lib/ai/validateRule";
import { buildRuleDraft, type RuleDraft } from "@/lib/ai/ruleDraft";
import type {
  ClassSlot,
  HHmm,
  LessonType,
  Module,
  ModuleColor,
  Semester,
  Weekday,
} from "@/lib/types";
import {
  EvalTable,
  NUS_EVAL_SEMESTER,
  issuesNote,
  percentile50,
  softCheck,
  withSlowFlag,
} from "./eval.helpers";

const SLOW_THRESHOLD_MS = 15_000;
const CREATED_AT = "2026-11-01T00:00:00+08:00";

const SEMESTER: Semester = {
  id: "sem-eval",
  name: NUS_EVAL_SEMESTER.name,
  school: NUS_EVAL_SEMESTER.school,
  startDate: NUS_EVAL_SEMESTER.startDate,
  teachingWeeks: NUS_EVAL_SEMESTER.teachingWeeks,
  recessAfterWeek: NUS_EVAL_SEMESTER.recessAfterWeek,
  hasReadingWeek: NUS_EVAL_SEMESTER.hasReadingWeek,
  examWeeks: NUS_EVAL_SEMESTER.examWeeks,
  createdAt: CREATED_AT,
};

function weekRange(start: number, end: number): number[] {
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

interface ModuleDef {
  code: string;
  name: string;
  color: ModuleColor;
}

const MODULE_DEFS: ModuleDef[] = [
  { code: "CS2040S", name: "Data Structures and Algorithms", color: "blue" },
  { code: "MA1521", name: "Calculus for Computing", color: "green" },
  { code: "CS2103T", name: "Software Engineering", color: "violet" },
];

const MODULES: Module[] = MODULE_DEFS.map((def) => ({
  id: `mod-${def.code.toLowerCase()}`,
  semesterId: SEMESTER.id,
  code: def.code,
  name: def.name,
  color: def.color,
  archived: false,
  createdAt: CREATED_AT,
}));

const MODULE_CODES = MODULES.map((module) => module.code);
const MODULE_BRIEFS = MODULES.map((module) => ({
  code: module.code,
  name: module.name,
}));

interface SlotDef {
  moduleCode: string;
  lessonType: LessonType;
  classNo: string;
  day: Weekday;
  start: HHmm;
  end: HHmm;
  weeks: number[];
}

const SLOT_DEFS: SlotDef[] = [
  {
    moduleCode: "CS2040S",
    lessonType: "Lecture",
    classNo: "L01",
    day: 1,
    start: "10:00",
    end: "12:00",
    weeks: weekRange(1, 13),
  },
  {
    moduleCode: "CS2040S",
    lessonType: "Tutorial",
    classNo: "T01",
    day: 2,
    start: "14:00",
    end: "15:00",
    weeks: weekRange(3, 13),
  },
  {
    moduleCode: "MA1521",
    lessonType: "Tutorial",
    classNo: "T01",
    day: 4,
    start: "09:00",
    end: "10:00",
    weeks: weekRange(2, 13),
  },
  {
    moduleCode: "CS2103T",
    lessonType: "Lecture",
    classNo: "L01",
    day: 5,
    start: "16:00",
    end: "18:00",
    weeks: weekRange(1, 13),
  },
];

function moduleIdFor(code: string): string {
  return `mod-${code.toLowerCase()}`;
}

const SLOTS: ClassSlot[] = SLOT_DEFS.map((def, index) => ({
  id: `slot-${index + 1}`,
  semesterId: SEMESTER.id,
  moduleId: moduleIdFor(def.moduleCode),
  lessonType: def.lessonType,
  classNo: def.classNo,
  day: def.day,
  start: def.start,
  end: def.end,
  venue: "",
  weeks: def.weeks,
  source: "nusmods",
  createdAt: CREATED_AT,
}));

const CLASS_SLOT_CONTEXT: RuleClassSlotContext[] = SLOT_DEFS.map((def) => ({
  moduleCode: def.moduleCode,
  lessonType: def.lessonType,
  day: def.day,
  start: def.start,
  end: def.end,
  weeks: def.weeks,
}));

interface RuleCase {
  name: string;
  text: string;
  expectedModule: string;
  expectedDays: Weekday[];
  expectedWeeks: number[];
  expectedDueTime: HHmm;
}

const CASES: RuleCase[] = [
  {
    name: "prep CS2040S tutorial night before",
    text: "prep for CS2040S tutorials the night before",
    expectedModule: "CS2040S",
    expectedDays: [1],
    expectedWeeks: weekRange(3, 13),
    expectedDueTime: "23:59",
  },
  {
    name: "CS2103T lecture recording day after",
    text: "watch CS2103T lecture recording the day after",
    expectedModule: "CS2103T",
    expectedDays: [6],
    expectedWeeks: weekRange(1, 13),
    expectedDueTime: "23:59",
  },
  {
    name: "MA1521 review sun 8pm weeks 1-6",
    text: "every sunday 8pm review MA1521 notes weeks 1-6",
    expectedModule: "MA1521",
    expectedDays: [7],
    expectedWeeks: weekRange(1, 6),
    expectedDueTime: "20:00",
  },
  {
    name: "MA1521 tutorial day 9am",
    text: "MA1521 tutorial due on the tutorial day 9am",
    expectedModule: "MA1521",
    expectedDays: [4],
    expectedWeeks: weekRange(2, 13),
    expectedDueTime: "09:00",
  },
  {
    name: "CS2040S problem set fri 2359",
    text: "every friday 2359 submit CS2040S problem set",
    expectedModule: "CS2040S",
    expectedDays: [5],
    expectedWeeks: weekRange(1, 13),
    expectedDueTime: "23:59",
  },
  {
    name: "CS2103T lecture prep day before 6pm",
    text: "prep for CS2103T lectures the day before at 6pm",
    expectedModule: "CS2103T",
    expectedDays: [4],
    expectedWeeks: weekRange(1, 13),
    expectedDueTime: "18:00",
  },
];

const table = new EvalTable("rule eval");
const durations: number[] = [];

function buildRequest(text: string): RuleAiRequest {
  return {
    text,
    modules: MODULE_BRIEFS,
    classSlots: CLASS_SLOT_CONTEXT,
    semester: NUS_EVAL_SEMESTER,
  };
}

function sameNumbers(actual: number[], expected: number[]): boolean {
  return (
    actual.length === expected.length &&
    actual.every((value, index) => value === expected[index])
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

describe.skipIf(!process.env.SOCLAAS_API_KEY)("rule eval", () => {
  for (const testCase of CASES) {
    it(testCase.name, async () => {
      const issues: string[] = [];
      let result: RuleAiResult | null = null;
      let failure: string | null = null;
      const started = performance.now();
      try {
        result = await chatJson<RuleAiResult>({
          model: "rule",
          reasoningEffort: "none",
          messages: ruleMessages(buildRequest(testCase.text)),
          validate: (raw: unknown) => validateRuleAiResult(raw, MODULE_CODES),
        });
      } catch (error) {
        failure = errorMessage(error);
      }
      const ms = performance.now() - started;
      durations.push(ms);

      if (failure !== null || result === null) {
        softCheck(issues, false, `error: ${failure ?? "no result"}`);
        table.add(
          testCase.name,
          ms,
          false,
          withSlowFlag(issuesNote(issues), ms, SLOW_THRESHOLD_MS),
        );
        return;
      }

      const built = buildRuleDraft(result, {
        modules: MODULES,
        slots: SLOTS,
        semester: SEMESTER,
      });
      if ("error" in built) {
        softCheck(issues, false, `draft error: ${built.error}`);
        table.add(
          testCase.name,
          ms,
          false,
          withSlowFlag(issuesNote(issues), ms, SLOW_THRESHOLD_MS),
        );
        return;
      }
      const draft: RuleDraft = built.draft;

      softCheck(
        issues,
        result.moduleCode === testCase.expectedModule,
        `expected module ${testCase.expectedModule} got ${result.moduleCode ?? "null"}`,
      );
      softCheck(
        issues,
        draft.moduleId === moduleIdFor(testCase.expectedModule),
        `expected moduleId ${moduleIdFor(testCase.expectedModule)} got ${draft.moduleId ?? "null"}`,
      );
      softCheck(
        issues,
        sameNumbers(draft.days, testCase.expectedDays),
        `expected days [${testCase.expectedDays.join(",")}] got [${draft.days.join(",")}]`,
      );
      softCheck(
        issues,
        sameNumbers(draft.weeks, testCase.expectedWeeks),
        `expected weeks ${testCase.expectedWeeks[0]}-${testCase.expectedWeeks[testCase.expectedWeeks.length - 1]} got ${draft.weeks.join(",")}`,
      );
      softCheck(
        issues,
        draft.dueTime === testCase.expectedDueTime,
        `expected dueTime ${testCase.expectedDueTime} got ${draft.dueTime}`,
      );

      const note =
        issues.length > 0
          ? issuesNote(issues)
          : `days [${draft.days.join(",")}] weeks ${draft.weeks[0]}-${draft.weeks[draft.weeks.length - 1]} due ${draft.dueTime}`;
      table.add(
        testCase.name,
        ms,
        issues.length === 0,
        withSlowFlag(note, ms, SLOW_THRESHOLD_MS),
      );
    });
  }

  afterAll(() => {
    table.print();
    if (durations.length === 0) return;
    const p50 = percentile50(durations);
    const maxMs = Math.max(...durations);
    const flag =
      p50 > SLOW_THRESHOLD_MS || maxMs > SLOW_THRESHOLD_MS
        ? ` FLAG(>${SLOW_THRESHOLD_MS}ms)`
        : "";
    console.log(
      `[eval] rule latency p50=${p50.toFixed(0)}ms max=${maxMs.toFixed(0)}ms${flag}`,
    );
  });
});
