// POST /api/ai/similar
// Checks new Canvas items against existing tasks for probable duplicates
// (fast model, JSON mode).

import type { SimilarAiRequest, SimilarAiResponse } from "@/lib/ai/contract";
import { validateSimilarResponse } from "@/lib/ai/validateSimilar";
import { handleAiPost } from "@/lib/server/aiRoute";
import { similarMessages } from "@/lib/server/similarPrompt";
import { parseSimilarRequest } from "@/lib/server/similarRequest";
import { chatJson } from "@/lib/server/llm";

// 60 entries with 200-char multibyte titles plus ids and dates exceed 40 KB.
const MAX_BODY_BYTES = 80_000;

export async function POST(request: Request): Promise<Response> {
  return handleAiPost<SimilarAiRequest, SimilarAiResponse>(request, {
    maxBytes: MAX_BODY_BYTES,
    parse: parseSimilarRequest,
    run: (req, signal) =>
      chatJson({
        model: "fast",
        messages: similarMessages(req),
        reasoningEffort: "low",
        maxTokens: 1500,
        timeoutMs: 30_000,
        signal,
        validate: (raw) => validateSimilarResponse(raw, req),
      }),
  });
}
