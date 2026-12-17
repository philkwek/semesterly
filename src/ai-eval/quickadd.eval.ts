// Live quick-add eval: runs real quick-add prompts through the gateway and
// checks the resolved dates, module codes and priorities.

import { afterAll, describe, it } from "vitest";
import type { QuickAddAiRequest, QuickAddAiResult } from "@/lib/ai/contract";
import { chatJson } from "@/lib/server/llm";
import { quickAddMessages } from "@/lib/server/aiPrompts";
import { validateQuickAddAiResult } from "@/lib/ai/validate";
import { resolveDateRef } from "@/lib/ai/dateRef";
import { parseISODate } from "@/lib/dates";
import {
  EvalTable,
  EVAL_NOW,
  NUS_EVAL_SEMESTER,
  issuesNote,
  percentile50,
  softCheck,
  withSlowFlag,
} from "./eval.helpers";

const MODULES = [
  { code: "CS2040S", name: "Data Structures and Algorithms" },
  { code: "CS2103T", name: "Software Engineering" },
  { code: "MA1521", name: "Calculus for Computing" },
  { code: "GEA1000", name: "Quantitative Reasoning with Data" },
];

const MODULE_CODES = MODULES.map((module) => module.code);
const NOW_DATE = new Date(EVAL_NOW);
const SLOW_THRESHOLD_MS = 2000;

interface QuickAddCase {
  name: string;
  text: string;
  /** Expected local due datetime prefix "YYYY-MM-DDTHH:mm". */
  expectedDue?: string;
  expectedModule?: string;
  maxPriority?: number;
  /** ISO weekday 1=Mon..7=Sun when the exact date is ambiguous. */
  expectedWeekday?: number;
}

const CASES: QuickAddCase[] = [
  {
    name: "lab week 7 fri 2359",
    text: "cs2040s lab 4 due week 7 fri 2359",
    expectedDue: "2027-03-05T23:59",
    expectedModule: "CS2040S",
  },
  {
    name: "tutorial next tuesday",
    text: "MA1521 tutorial 3 next tuesday",
    expectedDue: "2027-01-19T23:59",
    expectedModule: "MA1521",
  },
  {
    name: "ip increment after recess",
    text: "submit cs2103t ip increment the thursday after recess week",
    expectedDue: "2027-03-04T23:59",
    expectedModule: "CS2103T",
  },
  {
    name: "quiz tmr 6pm",
    text: "GEA1000 quiz tmr 6pm",
    expectedDue: "2027-01-16T18:00",
    expectedModule: "GEA1000",
  },
  {
    name: "urgent ps2 friday",
    text: "urgent: CS2040S PS2 by friday",
    expectedModule: "CS2040S",
    maxPriority: 2,
    expectedWeekday: 5,
  },
  {
    name: "tp v1.3 week 10 wed",
    text: "CS2103T tP v1.3 due week 10 wed 2359",
    expectedDue: "2027-03-24T23:59",
    expectedModule: "CS2103T",
  },
  {
    name: "midterm reading week fri",
    text: "MA1521 midterm in reading week friday 9am",
    expectedDue: "2027-04-23T09:00",
    expectedModule: "MA1521",
  },
  {
    name: "final exam week 1 mon",
    text: "CS2040S final exam exam week 1 monday 9am",
    expectedDue: "2027-04-26T09:00",
    expectedModule: "CS2040S",
  },
  {
    name: "essay in 3 days 5pm",
    text: "GEA1000 essay due in 3 days 5pm",
    expectedDue: "2027-01-18T17:00",
    expectedModule: "GEA1000",
  },
  {
    name: "lab 2 week 1 sunday",
    text: "CS2040S lab 2 due week 1 sunday 2359",
    expectedDue: "2027-01-17T23:59",
    expectedModule: "CS2040S",
  },
];

const table = new EvalTable("quick-add eval");
const durations: number[] = [];

function buildRequest(text: string): QuickAddAiRequest {
  return {
    text,
    modules: MODULES,
    semester: NUS_EVAL_SEMESTER,
    now: EVAL_NOW,
  };
}

function isoWeekdayOf(isoDate: string): number {
  const day = parseISODate(isoDate).getDay();
  return day === 0 ? 7 : day;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

describe.skipIf(!process.env.SOCLAAS_API_KEY)("quick-add eval", () => {
  for (const testCase of CASES) {
    it(testCase.name, async () => {
      const issues: string[] = [];
      let result: QuickAddAiResult | null = null;
      let failure: string | null = null;
      const started = performance.now();
      try {
        result = await chatJson<QuickAddAiResult>({
          model: "fast",
          reasoningEffort: "low",
          messages: quickAddMessages(buildRequest(testCase.text)),
          validate: (raw: unknown) => validateQuickAddAiResult(raw, MODULE_CODES),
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

      const resolved = resolveDateRef(NUS_EVAL_SEMESTER, result.date, NOW_DATE);
      const due = resolved.due;
      softCheck(issues, due !== null, "date did not resolve");

      if (testCase.expectedDue !== undefined) {
        softCheck(
          issues,
          due?.slice(0, 16) === testCase.expectedDue,
          `expected ${testCase.expectedDue} got ${due?.slice(0, 16) ?? "null"}`,
        );
      }
      if (testCase.expectedWeekday !== undefined && due !== null) {
        const weekday = isoWeekdayOf(due.slice(0, 10));
        softCheck(
          issues,
          weekday === testCase.expectedWeekday,
          `expected weekday ${testCase.expectedWeekday} got ${weekday}`,
        );
      }
      if (testCase.expectedModule !== undefined) {
        softCheck(
          issues,
          result.moduleCode === testCase.expectedModule,
          `expected module ${testCase.expectedModule} got ${result.moduleCode ?? "null"}`,
        );
      }
      if (testCase.maxPriority !== undefined) {
        softCheck(
          issues,
          result.priority <= testCase.maxPriority,
          `expected priority <= ${testCase.maxPriority} got ${result.priority}`,
        );
      }

      const note =
        issues.length > 0
          ? issuesNote(issues)
          : `due ${due?.slice(0, 16) ?? "null"} ${result.kind}`;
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
      `[eval] quick-add latency p50=${p50.toFixed(0)}ms max=${maxMs.toFixed(0)}ms${flag}`,
    );
  });
});
