// POST /api/ai/outline
// Extracts graded deliverables and key dates from module outline text
// (text model, JSON mode).

import type { OutlineRequest, OutlineResponse } from "@/lib/ai/contract";
import { validateOutlineResponse } from "@/lib/ai/validate";
import { handleAiPost } from "@/lib/server/aiRoute";
import { outlineMessages } from "@/lib/server/aiPrompts";
import { parseOutlineRequest } from "@/lib/server/aiRequests";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 800_000;

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleAiPost<OutlineRequest, OutlineResponse>(request, {
    maxBytes: MAX_BODY_BYTES,
    parse: parseOutlineRequest,
    run: (req, signal) =>
      chatJson({
        model: "text",
        messages: outlineMessages(req),
        reasoningEffort: "none",
        maxTokens: 8000,
        timeoutMs: 55_000,
        signal,
        validate: validateOutlineResponse,
      }),
  });
}
