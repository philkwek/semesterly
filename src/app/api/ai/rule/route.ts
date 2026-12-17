// POST /api/ai/rule
// Turns a plain-English automation description into an automation rule draft
// (text model, JSON mode).

import type { RuleAiRequest, RuleAiResponse } from "@/lib/ai/contract";
import { validateRuleAiResult } from "@/lib/ai/validateRule";
import { handleAiPost } from "@/lib/server/aiRoute";
import { ruleMessages } from "@/lib/server/rulePrompt";
import { parseRuleRequest } from "@/lib/server/ruleRequest";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 50_000;

// Vercel function limit; must exceed the LLM timeout below.
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleAiPost<RuleAiRequest, RuleAiResponse>(request, {
    maxBytes: MAX_BODY_BYTES,
    parse: parseRuleRequest,
    run: async (req, signal) => {
      const result = await chatJson({
        model: "rule",
        messages: ruleMessages(req),
        reasoningEffort: "none",
        maxTokens: 2500,
        timeoutMs: 45_000,
        signal,
        validate: (raw) => validateRuleAiResult(raw, req.modules.map((m) => m.code)),
      });
      return { result };
    },
  });
}
