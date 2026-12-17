// Shared POST route wrapper for /api/ai/* handlers. Kept separate from
// aiGuard.ts so route tests that mock @/lib/server/aiGuard intercept requireAiUser.

import type { AiErrorCode } from "@/lib/ai/contract";
import { aiError, aiUnavailable, readJsonBody, requireAiUser } from "./aiGuard";

export async function handleAiPost<TReq, TRes>(
  request: Request,
  opts: {
    maxBytes: number;
    parse: (raw: unknown) => { value: TReq } | { error: AiErrorCode; message: string };
    run: (req: TReq, signal: AbortSignal) => Promise<TRes>;
  },
): Promise<Response> {
  const auth = await requireAiUser(request);
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(request, opts.maxBytes);
  if (body instanceof Response) return body;

  const parsed = opts.parse(body.body);
  if ("error" in parsed) {
    return aiError(parsed.error, parsed.message, parsed.error === "too_large" ? 413 : 400);
  }

  try {
    const response = await opts.run(parsed.value, request.signal);
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return aiUnavailable();
  }
}
