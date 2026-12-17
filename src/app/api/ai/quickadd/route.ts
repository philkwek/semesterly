// POST /api/ai/quickadd
// Turns one quick-add line into a single task draft (text model, JSON mode).

import type { QuickAddAiResponse } from "@/lib/ai/contract";
import { validateQuickAddAiResult } from "@/lib/ai/validate";
import { handleAiPost } from "@/lib/server/aiRoute";
import { quickAddMessages } from "@/lib/server/aiPrompts";
import { parseQuickAddRequest } from "@/lib/server/aiRequests";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 20_000;

export async function POST(request: Request): Promise<Response> {
  return handleAiPost<ReturnType<typeof parseQuickAddRequest> extends infer R ? (R extends { value: infer V } ? V : never) : never, QuickAddAiResponse>(
    request,
    {
      maxBytes: MAX_BODY_BYTES,
      parse: parseQuickAddRequest,
      run: async (req, signal) => {
        const result = await chatJson({
          model: "fast",
          messages: quickAddMessages(req),
          reasoningEffort: "low",
          maxTokens: 400,
          timeoutMs: 15_000,
          signal,
          validate: (raw) => validateQuickAddAiResult(raw, req.modules.map((m) => m.code)),
        });
        return { result };
      },
    },
  );
}
