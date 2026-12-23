// Live organise-note eval: restructures messy notes through the gateway and
// records time, attempts and whether every word survived. Set
// ORGANISE_EVAL_OUT to a folder to also save each result for reading.

import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, it } from "vitest";
import type { OrganiseRequest } from "@/lib/ai/contract";
import { validateOrganiseResponse } from "@/lib/ai/validateOrganise";
import { chatJson, type LlmModelKind } from "@/lib/server/llm";
import { organiseMessages } from "@/lib/server/organisePrompt";
import { EvalTable, issuesNote, readTextFixture, sampleOutlinePath, softCheck } from "./eval.helpers";

const NOTES_DIR = path.join(process.cwd(), "src", "ai-eval", "fixtures", "notes");
const note = (name: string) => readTextFixture(path.join(NOTES_DIR, `${name}.md`));

const CASES: { name: string; title: string; body: string }[] = [
  { name: "heaps", title: "Lec 4", body: note("messy-heaps") },
  { name: "mixed", title: "wk5", body: note("messy-mixed") },
  { name: "long", title: "CS2040S revision", body: note("messy-long") },
  {
    name: "near-limit",
    title: "Everything",
    body: [note("messy-long"), readTextFixture(sampleOutlinePath()), note("messy-heaps")].join("\n"),
  },
];

const MODELS: LlmModelKind[] = ["text", "rule"];
const table = new EvalTable("organise eval");

async function runCase(model: LlmModelKind, req: OrganiseRequest, name: string): Promise<void> {
  const issues: string[] = [];
  const problems: string[] = [];
  let attempts = 0;
  const started = performance.now();
  try {
    const result = await chatJson({
      model,
      messages: organiseMessages(req),
      reasoningEffort: "none",
      maxTokens: 10_000,
      timeoutMs: 55_000,
      fetchImpl: (input, init) => {
        attempts += 1;
        return fetch(input, init);
      },
      validate: (raw) => {
        const checked = validateOrganiseResponse(raw, req);
        if (typeof checked === "string") problems.push(checked.slice(checked.indexOf("Removed:")));
        return checked;
      },
    });
    const out = process.env.ORGANISE_EVAL_OUT;
    if (out) writeFileSync(path.join(out, `${name}-${model}.md`), result.markdown);
    softCheck(issues, result.markdown.trim() !== req.body.trim(), "note unchanged");
  } catch (error) {
    softCheck(issues, false, error instanceof Error ? error.message : "unknown error");
  }
  const ms = performance.now() - started;
  for (const problem of problems) console.log(`[eval] ${name} ${model}: ${problem.slice(0, 600)}`);
  table.add(
    `${name} ${model} (${req.body.length} chars)`,
    ms,
    issues.length === 0,
    `calls=${attempts} ${issuesNote(issues)}`,
  );
}

describe.skipIf(!process.env.SOCLAAS_API_KEY)("organise eval", () => {
  for (const model of MODELS) {
    it(`keeps every word (${model})`, async () => {
      await Promise.all(
        CASES.map(({ name, title, body }) => runCase(model, { title, body }, name)),
      );
    });
  }

  afterAll(() => {
    table.print();
  });
});
