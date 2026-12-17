// Live outline-extraction eval: runs real outline prompts through the gateway
// and checks the sample fixture's expected deliverables and dates.

import { afterAll, describe, it } from "vitest";
import path from "node:path";
import type { OutlineItem, OutlineRequest, OutlineResponse } from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import { chatJson } from "@/lib/server/llm";
import { outlineMessages } from "@/lib/server/aiPrompts";
import { validateOutlineResponse } from "@/lib/ai/validate";
import { resolveDateRef } from "@/lib/ai/dateRef";
import { parseISODate } from "@/lib/dates";
import {
  EvalTable,
  EVAL_TODAY,
  NUS_EVAL_SEMESTER,
  issuesNote,
  listPrivateFiles,
  readTextFixture,
  sampleOutlinePath,
  softCheck,
  withSlowFlag,
} from "./eval.helpers";

const SLOW_THRESHOLD_MS = 15_000;
const NOW_DATE = parseISODate(EVAL_TODAY);

interface ExpectedOutlineItem {
  label: string;
  keyword: RegExp;
  /** Expected local due datetime prefix "YYYY-MM-DDTHH:mm". */
  due: string;
  weightPercent?: number;
}

const EXPECTED_SAMPLE_ITEMS: ExpectedOutlineItem[] = [
  { label: "Quiz week 3", keyword: /quiz/i, due: "2027-01-29T23:59" },
  { label: "Quiz week 4", keyword: /quiz/i, due: "2027-02-05T23:59" },
  { label: "Quiz week 5", keyword: /quiz/i, due: "2027-02-12T23:59" },
  { label: "Quiz week 6", keyword: /quiz/i, due: "2027-02-19T23:59" },
  {
    label: "Midterm week 7",
    keyword: /midterm|mid-term/i,
    due: "2027-03-04T18:00",
    weightPercent: 20,
  },
  {
    label: "Project phase 1",
    keyword: /proposal|phase\s*1/i,
    due: "2027-02-11T23:59",
    weightPercent: 10,
  },
  {
    label: "Project phase 2",
    keyword: /prototype|demo|phase\s*2/i,
    due: "2027-03-24T23:59",
    weightPercent: 15,
  },
  {
    label: "Project phase 3",
    keyword: /final report|report|phase\s*3/i,
    due: "2027-04-16T23:59",
    weightPercent: 15,
  },
  {
    label: "Final exam week 1",
    keyword: /final|exam/i,
    due: "2027-04-26T09:00",
    weightPercent: 30,
  },
];

const table = new EvalTable("outline eval");
const privateTextFiles = listPrivateFiles(["txt"]);

function outlineRequest(
  text: string,
  moduleCode: string,
  moduleName: string,
): OutlineRequest {
  return {
    moduleCode,
    moduleName,
    semester: NUS_EVAL_SEMESTER,
    today: EVAL_TODAY,
    text,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

function resolvedDuePrefix(item: OutlineItem): string | null {
  const due = resolveDateRef(NUS_EVAL_SEMESTER, item.date, NOW_DATE).due;
  return due === null ? null : due.slice(0, 16);
}

describe.skipIf(!process.env.SOCLAAS_API_KEY)("outline eval", () => {
  it("sample outline fixture", async () => {
    const issues: string[] = [];
    let items: OutlineItem[] = [];
    let failure: string | null = null;
    const started = performance.now();
    try {
      const text = readTextFixture(sampleOutlinePath());
      const result = await chatJson<OutlineResponse>({
        model: "text",
        messages: outlineMessages(outlineRequest(text, "CS2999", "Fictional Systems")),
        timeoutMs: 120_000,
        validate: validateOutlineResponse,
      });
      items = result.items;
    } catch (error) {
      failure = errorMessage(error);
    }
    const ms = performance.now() - started;

    if (failure !== null) {
      softCheck(issues, false, `error: ${failure}`);
      table.add(
        "sample-outline.txt",
        ms,
        false,
        withSlowFlag(issuesNote(issues), ms, SLOW_THRESHOLD_MS),
      );
      return;
    }

    softCheck(
      issues,
      items.length >= EXPECTED_SAMPLE_ITEMS.length,
      `expected >= ${EXPECTED_SAMPLE_ITEMS.length} items got ${items.length}`,
    );
    for (const expected of EXPECTED_SAMPLE_ITEMS) {
      const matches = items.filter((item) => resolvedDuePrefix(item) === expected.due);
      const found = matches.length > 0;
      softCheck(issues, found, `missing ${expected.label} @ ${expected.due}`);
      if (!found) continue;
      softCheck(
        issues,
        matches.some((item) => expected.keyword.test(item.title)),
        `${expected.label} title did not match ${expected.keyword}`,
      );
      if (expected.weightPercent !== undefined) {
        softCheck(
          issues,
          matches.some((item) => item.weightPercent === expected.weightPercent),
          `${expected.label} weight expected ${expected.weightPercent}`,
        );
      }
    }

    const note =
      issues.length > 0 ? issuesNote(issues) : `items=${items.length}`;
    table.add(
      "sample-outline.txt",
      ms,
      issues.length === 0,
      withSlowFlag(note, ms, SLOW_THRESHOLD_MS),
    );
  });

  it.skipIf(privateTextFiles.length === 0)("private outline fixtures", async () => {
    for (const file of privateTextFiles) {
      const issues: string[] = [];
      let itemCount = 0;
      let failure: string | null = null;
      const name = path.basename(file);
      const started = performance.now();
      try {
        const text = readTextFixture(file).slice(0, AI_LIMITS.outlineMaxChars);
        const base = path.basename(file, path.extname(file));
        const result = await chatJson<OutlineResponse>({
          model: "text",
          messages: outlineMessages(outlineRequest(text, base, base)),
          timeoutMs: 120_000,
          validate: validateOutlineResponse,
        });
        itemCount = result.items.length;
      } catch (error) {
        failure = errorMessage(error);
      }
      const ms = performance.now() - started;

      if (failure !== null) {
        softCheck(issues, false, `error: ${failure}`);
      }
      const note =
        issues.length > 0 ? issuesNote(issues) : `items=${itemCount}`;
      table.add(
        name,
        ms,
        issues.length === 0,
        withSlowFlag(note, ms, SLOW_THRESHOLD_MS),
      );
    }
  });

  afterAll(() => {
    table.print();
  });
});
