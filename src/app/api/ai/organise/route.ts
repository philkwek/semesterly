// POST /api/ai/organise
// Restructures a note without changing its words (text model, JSON mode).

import type { OrganiseRequest, OrganiseResponse } from "@/lib/ai/contract";
import { validateOrganiseResponse } from "@/lib/ai/validateOrganise";
import { handleAiPost } from "@/lib/server/aiRoute";
import { chatJson } from "@/lib/server/llm";
import { organiseMessages } from "@/lib/server/organisePrompt";
import { parseOrganiseRequest } from "@/lib/server/organiseRequest";

// 12,000 characters at up to 3 bytes each, plus JSON overhead.
const MAX_BODY_BYTES = 80_000;

// Vercel function limit; must exceed the LLM timeout below.
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleAiPost<OrganiseRequest, OrganiseResponse>(request, {
    maxBytes: MAX_BODY_BYTES,
    parse: parseOrganiseRequest,
    run: (req, signal) =>
      chatJson({
        model: "text",
        messages: organiseMessages(req),
        // Reasoning makes this 10x slower and does not keep more words; the validator checks them.
        reasoningEffort: "none",
        maxTokens: 10_000,
        timeoutMs: 55_000,
        signal,
        validate: (raw) => validateOrganiseResponse(raw, req),
      }),
  });
}
