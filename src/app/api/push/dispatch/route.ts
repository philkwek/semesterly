// GET/POST /api/push/dispatch
// Cron-triggered endpoint that sends due deadline reminders via Web Push.
// Protected by the CRON_SECRET bearer token.

import { createFirestoreDeps, dispatchDueReminders } from "@/lib/server/dispatch";
import { isAdminConfigured } from "@/lib/server/firebaseAdmin";
import { isPushConfigured } from "@/lib/server/push";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET ?? "";
  const authorization = request.headers.get("authorization") ?? "";
  if (secret.length === 0 || authorization !== `Bearer ${secret}`) {
    return json({ error: "unauthorized" }, 401);
  }

  if (!isAdminConfigured() || !isPushConfigured()) {
    return json({ error: "not_configured" }, 503);
  }

  try {
    const result = await dispatchDueReminders(createFirestoreDeps());
    return json(result, 200);
  } catch (error) {
    console.error("Push dispatch failed", error);
    return json({ error: "dispatch_failed" }, 500);
  }
}

export const POST = GET;
