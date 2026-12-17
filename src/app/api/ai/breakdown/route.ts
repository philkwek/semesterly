// POST /api/ai/breakdown
// Breaks one task into 3-5 sequential steps with effort shares (text model,
// JSON mode).

import type { BreakdownResponse } from "@/lib/ai/contract";
import { validateBreakdownResponse } from "@/lib/ai/validateBreakdown";
import {
  aiError,
  aiUnavailable,
  readJsonBody,
  requireAiUser,
} from "@/lib/server/aiGuard";
import { breakdownMessages } from "@/lib/server/breakdownPrompt";
import { parseBreakdownRequest } from "@/lib/server/breakdownRequest";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 30_000;

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported. We send Cache-Control:
// no-store instead.

export async function POST(request: Request): Promise<Response> {
  const auth = await requireAiUser(request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (body instanceof Response) return body;

  const parsed = parseBreakdownRequest(body.body);
  if ("error" in parsed) {
    return aiError(parsed.error, parsed.message, 400);
  }
  const req = parsed.value;

  try {
    const result = await chatJson({
      model: "text",
      messages: breakdownMessages(req),
      reasoningEffort: "none",
      maxTokens: 600,
      timeoutMs: 30_000,
      validate: validateBreakdownResponse,
    });
    const response: BreakdownResponse = result;
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return aiUnavailable();
  }
}
