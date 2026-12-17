// GET /api/ai/status
// Reports whether AI assist is usable for the current signed-in user
// (gateway configured AND uid on the allowlist). Always 200 with no-store.

import type { AiStatusResponse } from "@/lib/ai/contract";
import { requireAiUser } from "@/lib/server/aiGuard";
import { isAiConfigured } from "@/lib/server/llm";

export async function GET(request: Request): Promise<Response> {
  if (!isAiConfigured()) {
    const body: AiStatusResponse = { available: false };
    return Response.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const auth = await requireAiUser(request);
  const body: AiStatusResponse = { available: !(auth instanceof Response) };
  return Response.json(body, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
