// Live breakdown eval: runs real task breakdown prompts through the gateway
// and checks step count, title length and the scheduled step dates.

import { afterAll, describe, it } from "vitest";
import type {
  BreakdownRequest,
  BreakdownResponse,
  BreakdownStep,
} from "@/lib/ai/contract";
import { chatJson } from "@/lib/server/llm";
import { breakdownMessages } from "@/lib/server/breakdownPrompt";
import { validateBreakdownResponse } from "@/lib/ai/validateBreakdown";
import { scheduleBreakdown, type ScheduledStep } from "@/lib/ai/breakdownSchedule";
import {
  addDays,
  combineDateTime,
  parseISODate,
  toISODate,
} from "@/lib/dates";
import type { ISODateTime, Semester, TaskKind } from "@/lib/types";
import {
  EvalTable,
  EVAL_NOW,
  EVAL_TODAY,
  NUS_EVAL_SEMESTER,
  issuesNote,
  percentile50,
  softCheck,
  withSlowFlag,
} from "./eval.helpers";

const SLOW_THRESHOLD_MS = 10_000;
const MAX_STEP_TITLE_CHARS = 80;
const MIN_STEPS = 2;
const MAX_STEPS = 6;

const SEMESTER: Semester = {
  id: "sem-eval",
  name: NUS_EVAL_SEMESTER.name,
  school: NUS_EVAL_SEMESTER.school,
  startDate: NUS_EVAL_SEMESTER.startDate,
  teachingWeeks: NUS_EVAL_SEMESTER.teachingWeeks,
  recessAfterWeek: NUS_EVAL_SEMESTER.recessAfterWeek,
  hasReadingWeek: NUS_EVAL_SEMESTER.hasReadingWeek,
  examWeeks: NUS_EVAL_SEMESTER.examWeeks,
  createdAt: "2026-11-01T00:00:00+08:00",
};

const TODAY = parseISODate(EVAL_TODAY);
const NOW_DATE = new Date(EVAL_NOW);

function dueIn(days: number, time: string): ISODateTime {
  return combineDateTime(toISODate(addDays(TODAY, days)), time);
}

interface BreakdownCase {
  name: string;
  title: string;
  notes: string;
  kind: TaskKind;
  moduleCode: string | null;
  due: ISODateTime;
}

const CASES: BreakdownCase[] = [
  {
    name: "essay due 10d",
    title: "CS2103T Refactoring Case Study Essay",
    notes:
      "Write a 1500-word essay comparing two refactoring techniques. Include an introduction, two body sections with code examples, a conclusion, and a references list in APA style. Submit as a PDF on Canvas.",
    kind: "assignment",
    moduleCode: "CS2103T",
    due: dueIn(10, "23:59"),
  },
  {
    name: "CS lab due 5d",
    title: "CS2040S Lab 3: Balanced Trees",
    notes:
      "Implement an AVL tree with insert and delete in Java, pass the provided test cases, write a short complexity analysis, and upload the zip to Canvas.",
    kind: "lab",
    moduleCode: "CS2040S",
    due: dueIn(5, "23:59"),
  },
  {
    name: "midterm exam 14d",
    title: "MA1521 Midterm Exam",
    notes:
      "Covers limits, continuity, differentiation rules, and Taylor series. Revise the lecture notes and tutorial sheets, then attempt the past-year paper under timed conditions.",
    kind: "exam",
    moduleCode: "MA1521",
    due: dueIn(14, "18:00"),
  },
];

const table = new EvalTable("breakdown eval");
const durations: number[] = [];

function buildRequest(testCase: BreakdownCase): BreakdownRequest {
  return {
    title: testCase.title,
    notes: testCase.notes,
    kind: testCase.kind,
    moduleCode: testCase.moduleCode,
    due: testCase.due,
    now: EVAL_NOW,
    existingSteps: [],
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

describe.skipIf(!process.env.SOCLAAS_API_KEY)("breakdown eval", () => {
  for (const testCase of CASES) {
    it(testCase.name, async () => {
      const issues: string[] = [];
      let response: BreakdownResponse | null = null;
      let failure: string | null = null;
      const started = performance.now();
      try {
        response = await chatJson<BreakdownResponse>({
          model: "text",
          reasoningEffort: "none",
          messages: breakdownMessages(buildRequest(testCase)),
          validate: validateBreakdownResponse,
        });
      } catch (error) {
        failure = errorMessage(error);
      }
      const ms = performance.now() - started;
      durations.push(ms);

      if (failure !== null || response === null) {
        softCheck(issues, false, `error: ${failure ?? "no result"}`);
        table.add(
          testCase.name,
          ms,
          false,
          withSlowFlag(issuesNote(issues), ms, SLOW_THRESHOLD_MS),
        );
        return;
      }

      const steps: BreakdownStep[] = response.steps;
      softCheck(
        issues,
        steps.length >= MIN_STEPS && steps.length <= MAX_STEPS,
        `expected ${MIN_STEPS}-${MAX_STEPS} steps got ${steps.length}`,
      );
      for (const [index, step] of steps.entries()) {
        softCheck(
          issues,
          step.title.length <= MAX_STEP_TITLE_CHARS,
          `step ${index + 1} title is ${step.title.length} chars`,
        );
      }

      const scheduled: ScheduledStep[] = scheduleBreakdown(steps, {
        due: testCase.due,
        now: NOW_DATE,
        semester: SEMESTER,
        slots: [],
      });
      const dueDate = testCase.due.slice(0, 10);
      for (const [index, item] of scheduled.entries()) {
        softCheck(
          issues,
          item.title.length <= MAX_STEP_TITLE_CHARS,
          `scheduled step ${index + 1} title is ${item.title.length} chars`,
        );
        softCheck(
          issues,
          item.byDate <= dueDate,
          `step ${index + 1} by ${item.byDate} is after due ${dueDate}`,
        );
        if (index > 0) {
          softCheck(
            issues,
            item.byDate >= scheduled[index - 1].byDate,
            `step ${index + 1} date decreases ${scheduled[index - 1].byDate} -> ${item.byDate}`,
          );
        }
      }

      const lastDate =
        scheduled.length > 0 ? scheduled[scheduled.length - 1].byDate : "none";
      const note =
        issues.length > 0
          ? issuesNote(issues)
          : `steps=${steps.length} last=${lastDate}`;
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
      `[eval] breakdown latency p50=${p50.toFixed(0)}ms max=${maxMs.toFixed(0)}ms${flag}`,
    );
  });
});
