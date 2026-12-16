// POST /api/push/test
// Sends a test push notification to every subscription belonging to the
// signed-in user (authenticated with a Firebase ID token).

import { getAdmin, isAdminConfigured } from "@/lib/server/firebaseAdmin";
import { verifyIdToken } from "@/lib/server/firebaseIdToken";
import type { StoredSubscription } from "@/lib/server/dispatch";
import { isPushConfigured, sendPush } from "@/lib/server/push";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!isAdminConfigured() || !isPushConfigured()) {
    return json({ error: "not_configured" }, 503);
  }

  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  if (!match) {
    return json({ error: "unauthorized" }, 401);
  }

  let admin: ReturnType<typeof getAdmin>;
  let uid: string;
  try {
    admin = getAdmin();
    uid = await verifyIdToken(match[1]);
  } catch {
    return json({ error: "unauthorized" }, 401);
  }

  try {
    const snapshot = await admin.db.collection(`users/${uid}/pushSubscriptions`).get();
    const subscriptions: StoredSubscription[] = [];
    for (const doc of snapshot.docs) {
      const data = doc.data() ?? {};
      const keys = data.keys as { p256dh?: unknown; auth?: unknown } | undefined;
      if (
        typeof data.endpoint !== "string" ||
        data.endpoint.length === 0 ||
        !keys ||
        typeof keys.p256dh !== "string" ||
        typeof keys.auth !== "string"
      ) {
        continue;
      }
      subscriptions.push({
        uid,
        id: doc.id,
        endpoint: data.endpoint,
        keys: { p256dh: keys.p256dh, auth: keys.auth },
      });
    }

    if (subscriptions.length === 0) {
      return json({ error: "no_subscriptions" }, 404);
    }

    let sent = 0;
    let gone = 0;
    let failed = 0;

    for (const sub of subscriptions) {
      const outcome = await sendPush(sub, {
        title: "Semesterly",
        body: "Push notifications are working.",
        url: "/settings",
        tag: "semesterly-test",
      });
      if (outcome === "ok") {
        sent += 1;
      } else if (outcome === "gone") {
        gone += 1;
        try {
          await admin.db
            .collection(`users/${uid}/pushSubscriptions`)
            .doc(sub.id)
            .delete();
        } catch (error) {
          console.error("Failed to delete stale push subscription", error);
        }
      } else {
        failed += 1;
      }
    }

    return json({ sent, gone, failed }, 200);
  } catch (error) {
    console.error("Push test failed", error);
    return json({ error: "test_failed" }, 500);
  }
}
