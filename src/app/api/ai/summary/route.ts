// POST /api/ai/summary
// Turns Canvas descriptions into point-form notes (fast model, JSON mode).

import type { SummaryAiRequest, SummaryAiResponse } from "@/lib/ai/contract";
import { validateSummaryResponse } from "@/lib/ai/validateSummary";
import { handleAiPost } from "@/lib/server/aiRoute";
import { chatJson } from "@/lib/server/llm";
import { summaryMessages } from "@/lib/server/summaryPrompt";
import { parseSummaryRequest } from "@/lib/server/summaryRequest";

// One description at the ceiling, at up to 3 bytes a character, plus room for JSON escapes.
const MAX_BODY_BYTES = 420_000;

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleAiPost<SummaryAiRequest, SummaryAiResponse>(request, {
    maxBytes: MAX_BODY_BYTES,
    parse: parseSummaryRequest,
    run: (req, signal) =>
      chatJson({
        model: "fast",
        messages: summaryMessages(req),
        reasoningEffort: "low",
        maxTokens: 3000,
        timeoutMs: 55_000,
        signal,
        validate: (raw) => validateSummaryResponse(raw, req),
      }),
  });
}
