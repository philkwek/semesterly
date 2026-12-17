// POST /api/ai/rule
// Turns a plain-English automation description into an automation rule draft
// (text model, JSON mode).

import type { RuleAiResponse } from "@/lib/ai/contract";
import { validateRuleAiResult } from "@/lib/ai/validateRule";
import {
  aiError,
  aiUnavailable,
  readJsonBody,
  requireAiUser,
} from "@/lib/server/aiGuard";
import { ruleMessages } from "@/lib/server/rulePrompt";
import { parseRuleRequest } from "@/lib/server/ruleRequest";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 50_000;

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported. We send Cache-Control:
// no-store instead.

export async function POST(request: Request): Promise<Response> {
  const auth = await requireAiUser(request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (body instanceof Response) return body;

  const parsed = parseRuleRequest(body.body);
  if ("error" in parsed) {
    return aiError(parsed.error, parsed.message, parsed.error === "too_large" ? 413 : 400);
  }
  const req = parsed.value;

  try {
    const result = await chatJson({
      model: "text",
      messages: ruleMessages(req),
      reasoningEffort: "low",
      maxTokens: 2500,
      timeoutMs: 30_000,
      validate: (raw) => validateRuleAiResult(raw, req.modules.map((m) => m.code)),
    });
    const response: RuleAiResponse = { result };
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return aiUnavailable();
  }
}
