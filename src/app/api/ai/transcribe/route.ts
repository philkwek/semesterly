// POST /api/ai/transcribe
// Transcribes one outline page image to markdown (vision model, plain text).

import type { TranscribeResponse } from "@/lib/ai/contract";
import { validateTranscription } from "@/lib/ai/validate";
import {
  aiError,
  aiUnavailable,
  readJsonBody,
  requireAiUser,
} from "@/lib/server/aiGuard";
import { transcribeMessages } from "@/lib/server/aiPrompts";
import { parseTranscribeRequest } from "@/lib/server/aiRequests";
import { chatText } from "@/lib/server/llm";

const MAX_BODY_BYTES = 1_500_000;

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported. We send Cache-Control:
// no-store instead.

export async function POST(request: Request): Promise<Response> {
  const auth = await requireAiUser(request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (body instanceof Response) return body;

  const parsed = parseTranscribeRequest(body.body);
  if ("error" in parsed) {
    return aiError(parsed.error, parsed.message, parsed.error === "too_large" ? 413 : 400);
  }
  const req = parsed.value;

  try {
    const raw = await chatText({
      model: "vision",
      messages: transcribeMessages(req.image, req.pageNumber),
      maxTokens: 4000,
      timeoutMs: 60_000,
    });
    const response: TranscribeResponse = {
      pageNumber: req.pageNumber,
      markdown: validateTranscription(raw),
    };
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return aiUnavailable();
  }
}
