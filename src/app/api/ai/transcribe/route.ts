// POST /api/ai/transcribe
// Transcribes one outline page image to markdown (vision model, plain text).

import type { TranscribeRequest, TranscribeResponse } from "@/lib/ai/contract";
import { validateTranscription } from "@/lib/ai/validate";
import { handleAiPost } from "@/lib/server/aiRoute";
import { handwritingMessages, transcribeMessages } from "@/lib/server/aiPrompts";
import { parseTranscribeRequest } from "@/lib/server/aiRequests";
import { chatText } from "@/lib/server/llm";

const MAX_BODY_BYTES = 1_500_000;

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleAiPost<TranscribeRequest, TranscribeResponse>(request, {
    maxBytes: MAX_BODY_BYTES,
    parse: parseTranscribeRequest,
    run: async (req, signal) => {
      const messages =
        req.source === "handwriting"
          ? handwritingMessages(req.image, req.pageNumber)
          : transcribeMessages(req.image, req.pageNumber);
      const raw = await chatText({
        model: "vision",
        messages,
        maxTokens: 4000,
        timeoutMs: 55_000,
        signal,
      });
      return {
        pageNumber: req.pageNumber,
        markdown: validateTranscription(raw),
      };
    },
  });
}
