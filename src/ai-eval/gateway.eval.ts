// Live gateway eval: checks JSON mode, reasoning_effort latency and vision
// transcription against the real SoCLaaS gateway. Run manually: `npm run eval`.

import { afterAll, describe, it } from "vitest";
import path from "node:path";
import type { ChatMessage, QuickAddAiRequest, QuickAddAiResult } from "@/lib/ai/contract";
import { chatJson, chatText } from "@/lib/server/llm";
import { quickAddMessages, transcribeMessages } from "@/lib/server/aiPrompts";
import { validateQuickAddAiResult, validateTranscription } from "@/lib/ai/validate";
import { resolveDateRef } from "@/lib/ai/dateRef";
import {
  EvalTable,
  EVAL_NOW,
  NUS_EVAL_SEMESTER,
  imageDataUrl,
  issuesNote,
  listPrivateFiles,
  softCheck,
} from "./eval.helpers";

const JSON_MODE_MESSAGES: ChatMessage[] = [
  { role: "system", content: "Reply with a single JSON object and nothing else." },
  { role: "user", content: 'Return exactly {"ok":true}.' },
];

const QUICK_ADD_MODULES = [
  { code: "CS2040S", name: "Data Structures and Algorithms" },
  { code: "CS2103T", name: "Software Engineering" },
  { code: "MA1521", name: "Calculus for Computing" },
  { code: "GEA1000", name: "Quantitative Reasoning with Data" },
];

const QUICK_ADD_REQUEST: QuickAddAiRequest = {
  text: "cs2040s lab 4 due week 7 fri 2359",
  modules: QUICK_ADD_MODULES,
  semester: NUS_EVAL_SEMESTER,
  now: EVAL_NOW,
};

const TEXT_MODULE_CODES = QUICK_ADD_MODULES.map((module) => module.code);

interface GatewayCompletion {
  choices?: { message?: { content?: unknown } }[];
}

const table = new EvalTable("gateway eval");
const imageFiles = listPrivateFiles(["png", "jpg", "jpeg"]);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

/** Wraps fetch, capturing raw assistant content without altering the response. */
function captureFetch(sink: string[]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const response = await fetch(input, init);
    try {
      const copy = response.clone();
      const data = (await copy.json()) as GatewayCompletion;
      const content = data.choices?.[0]?.message?.content;
      if (typeof content === "string") sink.push(content);
    } catch {
      // Body inspection is best-effort; the real call still sees the response.
    }
    return response;
  }) as typeof fetch;
}

/** True only when the raw reply is a bare parseable JSON object. */
function isCleanJson(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!process.env.SOCLAAS_API_KEY)("gateway eval", () => {
  it("text model honours JSON mode", async () => {
    const raws: string[] = [];
    const issues: string[] = [];
    let okResult = false;
    const started = performance.now();
    try {
      const result = await chatJson<{ ok: boolean }>({
        model: "text",
        messages: JSON_MODE_MESSAGES,
        fetchImpl: captureFetch(raws),
        validate: (raw: unknown): { ok: boolean } | string => {
          const record = raw as { ok?: unknown } | null;
          return record !== null && typeof record === "object" && record.ok === true
            ? { ok: true }
            : 'expected {"ok":true}';
        },
      });
      okResult = result.ok === true;
    } catch (error) {
      softCheck(issues, false, `error: ${errorMessage(error)}`);
    }
    const ms = performance.now() - started;
    const raw = raws[0] ?? "";
    const cleanJson = isCleanJson(raw);
    softCheck(issues, okResult, 'expected {"ok":true}');
    softCheck(issues, cleanJson, "raw reply was not clean JSON");
    const note =
      issues.length > 0
        ? issuesNote(issues)
        : cleanJson
          ? "clean JSON"
          : "non-clean JSON";
    table.add("json-mode trivial", ms, issues.length === 0, note);
  });

  it("compares reasoning_effort none vs low latency", async () => {
    const efforts = ["none", "low"] as const;
    for (const effort of efforts) {
      const issues: string[] = [];
      let resolvedDue: string | null = null;
      const started = performance.now();
      try {
        const result = await chatJson<QuickAddAiResult>({
          model: "text",
          messages: quickAddMessages(QUICK_ADD_REQUEST),
          reasoningEffort: effort,
          validate: (raw: unknown) => validateQuickAddAiResult(raw, TEXT_MODULE_CODES),
        });
        resolvedDue = resolveDateRef(
          NUS_EVAL_SEMESTER,
          result.date,
          new Date(EVAL_NOW),
        ).due;
        softCheck(issues, resolvedDue !== null, "date did not resolve");
        softCheck(
          issues,
          resolvedDue?.slice(0, 16) === "2027-03-05T23:59",
          `expected 2027-03-05T23:59 got ${resolvedDue?.slice(0, 16) ?? "null"}`,
        );
      } catch (error) {
        softCheck(issues, false, `error: ${errorMessage(error)}`);
      }
      const ms = performance.now() - started;
      const note =
        issues.length > 0
          ? issuesNote(issues)
          : `due ${resolvedDue?.slice(0, 16) ?? "null"}`;
      table.add(`reasoning ${effort}`, ms, issues.length === 0, note);
    }
  });

  it.skipIf(imageFiles.length === 0)("vision transcribes private page images", async () => {
    for (const [index, file] of imageFiles.entries()) {
      const pageNumber = index + 1;
      const issues: string[] = [];
      let markdownLength = 0;
      const started = performance.now();
      try {
        const raw = await chatText({
          model: "vision",
          messages: transcribeMessages(imageDataUrl(file), pageNumber),
          timeoutMs: 120_000,
        });
        const markdown = validateTranscription(raw);
        markdownLength = markdown.length;
        softCheck(issues, markdownLength > 0, "empty transcription");
      } catch (error) {
        softCheck(issues, false, `error: ${errorMessage(error)}`);
      }
      const ms = performance.now() - started;
      const note =
        issues.length > 0 ? issuesNote(issues) : `len=${markdownLength}`;
      table.add(`vision ${path.basename(file)}`, ms, issues.length === 0, note);
    }
  });

  afterAll(() => {
    table.print();
  });
});
