// GET /api/ai/status
// Reports whether AI assist is usable for the current signed-in user
// (gateway configured AND uid on the allowlist). 200 with no-store, or 503
// when sign-in cannot be checked right now.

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
  // An outage must not be reported as "not available": the client would cache that.
  if (auth instanceof Response && auth.status === 503) return auth;
  const body: AiStatusResponse = { available: !(auth instanceof Response) };
  return Response.json(body, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
