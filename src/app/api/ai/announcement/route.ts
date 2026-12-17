// POST /api/ai/announcement
// Reads one Canvas course announcement and suggests deadline updates or new
// dated graded tasks (fast model, JSON mode).

import type { AnnouncementAiRequest, AnnouncementAiResponse } from "@/lib/ai/contract";
import { validateAnnouncementResponse } from "@/lib/ai/validateAnnouncement";
import { handleAiPost } from "@/lib/server/aiRoute";
import { announcementMessages } from "@/lib/server/announcementPrompt";
import { parseAnnouncementRequest } from "@/lib/server/announcementRequest";
import { chatJson } from "@/lib/server/llm";

const MAX_BODY_BYTES = 40_000;

export async function POST(request: Request): Promise<Response> {
  return handleAiPost<AnnouncementAiRequest, AnnouncementAiResponse>(request, {
    maxBytes: MAX_BODY_BYTES,
    parse: parseAnnouncementRequest,
    run: (req, signal) =>
      chatJson({
        model: "fast",
        messages: announcementMessages(req),
        reasoningEffort: "low",
        maxTokens: 1500,
        timeoutMs: 30_000,
        signal,
        validate: (raw) =>
          validateAnnouncementResponse(raw, new Set(req.tasks.map((task) => task.id))),
      }),
  });
}
