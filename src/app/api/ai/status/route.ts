// GET /api/ai/status
// Reports whether AI assist is usable for the current signed-in user
// (gateway configured AND uid on the allowlist). Always 200 with no-store.

import type { AiStatusResponse } from "@/lib/ai/contract";
import { requireAiUser } from "@/lib/server/aiGuard";

// Note: `next.config.ts` enables `cacheComponents`, so route segment configs
// such as `export const dynamic` are not supported. We send Cache-Control:
// no-store instead.

export async function GET(request: Request): Promise<Response> {
  const auth = await requireAiUser(request);
  const body: AiStatusResponse = { available: !(auth instanceof Response) };
  return Response.json(body, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
