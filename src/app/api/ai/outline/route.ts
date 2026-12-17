// POST /api/ai/outline
// Extracts graded deliverables and key dates from module outline text
// (text model, JSON mode).

import type { OutlineResponse } from "@/lib/ai/contract";
import { validateOutlineResponse } from "@/lib/ai/validate";
import {
  aiError,
  aiUnavailable,
  readJsonBody,
  requireAiUser,
} from "@/lib/server/aiGuard";
import { outlineMessages } from "@/lib/server/aiPrompts";
import { parseOutlineRequest } from "@/lib/server/aiRequests";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 800_000;

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported. We send Cache-Control:
// no-store instead.

export async function POST(request: Request): Promise<Response> {
  const auth = await requireAiUser(request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (body instanceof Response) return body;

  const parsed = parseOutlineRequest(body.body);
  if ("error" in parsed) {
    return aiError(parsed.error, parsed.message, parsed.error === "too_large" ? 413 : 400);
  }
  const req = parsed.value;

  try {
    const result = await chatJson({
      model: "text",
      messages: outlineMessages(req),
      reasoningEffort: "none",
      maxTokens: 8000,
      timeoutMs: 90_000,
      validate: validateOutlineResponse,
    });
    const response: OutlineResponse = result;
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return aiUnavailable();
  }
}
