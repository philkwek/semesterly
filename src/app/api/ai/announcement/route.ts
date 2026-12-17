// POST /api/ai/announcement
// Reads one Canvas course announcement and suggests deadline updates or new
// dated graded tasks (fast model, JSON mode).

import type { AnnouncementAiResponse } from "@/lib/ai/contract";
import { validateAnnouncementResponse } from "@/lib/ai/validateAnnouncement";
import {
  aiError,
  aiUnavailable,
  readJsonBody,
  requireAiUser,
} from "@/lib/server/aiGuard";
import { announcementMessages } from "@/lib/server/announcementPrompt";
import { parseAnnouncementRequest } from "@/lib/server/announcementRequest";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 40_000;

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported. We send Cache-Control:
// no-store instead.

export async function POST(request: Request): Promise<Response> {
  const auth = await requireAiUser(request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (body instanceof Response) return body;

  const parsed = parseAnnouncementRequest(body.body);
  if ("error" in parsed) {
    return aiError(parsed.error, parsed.message, 400);
  }
  const req = parsed.value;

  try {
    const result = await chatJson({
      model: "fast",
      messages: announcementMessages(req),
      reasoningEffort: "low",
      maxTokens: 1500,
      timeoutMs: 30_000,
      validate: (raw) =>
        validateAnnouncementResponse(raw, new Set(req.tasks.map((task) => task.id))),
    });
    const response: AnnouncementAiResponse = result;
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return aiUnavailable();
  }
}
