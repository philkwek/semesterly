// POST /api/ai/quickadd
// Turns one quick-add line into a single task draft (text model, JSON mode).

import type { QuickAddAiResponse } from "@/lib/ai/contract";
import { validateQuickAddAiResult } from "@/lib/ai/validate";
import {
  aiError,
  aiUnavailable,
  readJsonBody,
  requireAiUser,
} from "@/lib/server/aiGuard";
import { quickAddMessages } from "@/lib/server/aiPrompts";
import { parseQuickAddRequest } from "@/lib/server/aiRequests";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 20_000;

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported. We send Cache-Control:
// no-store instead.

export async function POST(request: Request): Promise<Response> {
  const auth = await requireAiUser(request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (body instanceof Response) return body;

  const parsed = parseQuickAddRequest(body.body);
  if ("error" in parsed) {
    return aiError(parsed.error, parsed.message, parsed.error === "too_large" ? 413 : 400);
  }
  const req = parsed.value;

  try {
    const result = await chatJson({
      model: "text",
      messages: quickAddMessages(req),
      reasoningEffort: "none",
      maxTokens: 400,
      timeoutMs: 15_000,
      validate: (raw) => validateQuickAddAiResult(raw, req.modules.map((m) => m.code)),
    });
    const response: QuickAddAiResponse = { result };
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return aiUnavailable();
  }
}
