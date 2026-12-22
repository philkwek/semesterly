// Deadline reminder dispatch orchestration. Pure logic with injected
// dependencies so it can be unit tested without Firebase or Web Push.

import { STALE_AFTER_MS } from "@/lib/push/reminders";
import { getAdmin } from "./firebaseAdmin";
import { sendPush, type PushPayload, type SendResult } from "./push";

export interface DueReminder {
  uid: string;
  /** Firestore document id of the reminder doc (legacy docs use the taskId). */
  docId: string;
  taskId: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  fireAt: number;
}

export interface StoredSubscription {
  uid: string;
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface DispatchDeps {
  now(): number;
  findDueReminders(nowMs: number, limit: number): Promise<DueReminder[]>;
  getSubscriptions(uid: string): Promise<StoredSubscription[]>;
  send(sub: StoredSubscription, payload: PushPayload): Promise<SendResult>;
  /** Takes a short lock on an unsent reminder; false when another run has it or it changed. */
  claim(reminder: DueReminder, nowMs: number): Promise<boolean>;
  /** Drops the lock after a failed send so the next run retries. */
  release(reminder: DueReminder): Promise<void>;
  /** Marks a reminder sent, unless it was deleted or moved to a new time. */
  markSent(reminder: DueReminder, sentAt: number): Promise<void>;
  deleteSubscription(uid: string, id: string): Promise<void>;
}

export { STALE_AFTER_MS };
export const BATCH_LIMIT = 200;
const CLAIM_MS = 2 * 60_000;

export interface DispatchResult {
  reminders: number;
  sent: number;
  stale: number;
  gone: number;
  failed: number;
}

export async function dispatchDueReminders(deps: DispatchDeps): Promise<DispatchResult> {
  const now = deps.now();
  const due = await deps.findDueReminders(now, BATCH_LIMIT);

  const result: DispatchResult = {
    reminders: due.length,
    sent: 0,
    stale: 0,
    gone: 0,
    failed: 0,
  };

  const byUid = new Map<string, DueReminder[]>();
  for (const reminder of due) {
    const list = byUid.get(reminder.uid);
    if (list) list.push(reminder);
    else byUid.set(reminder.uid, [reminder]);
  }

  const users = [...byUid];
  const outcomes = await Promise.allSettled(
    users.map(([uid, reminders]) => dispatchForUser(deps, uid, reminders, now, result)),
  );
  outcomes.forEach((outcome, index) => {
    if (outcome.status === "rejected") {
      console.error(`Push dispatch failed for user ${users[index][0]}`, outcome.reason);
    }
  });

  return result;
}

async function dispatchForUser(
  deps: DispatchDeps,
  uid: string,
  reminders: DueReminder[],
  now: number,
  result: DispatchResult,
): Promise<void> {
  // One failed write must not stop the others, which would re-send them next run.
  const mark = async (reminder: DueReminder) => {
    try {
      await deps.markSent(reminder, now);
    } catch (error) {
      console.warn("[push] markSent skipped", error);
    }
  };

  const stale: DueReminder[] = [];
  const fresh: DueReminder[] = [];
  for (const reminder of reminders) {
    if (reminder.fireAt < now - STALE_AFTER_MS) stale.push(reminder);
    else fresh.push(reminder);
  }

  await Promise.all(stale.map(mark));
  result.stale += stale.length;
  if (fresh.length === 0) return;

  const subscriptions = await deps.getSubscriptions(uid);
  if (subscriptions.length === 0) {
    // No devices to deliver to: mark sent so we don't retry forever.
    await Promise.all(fresh.map(mark));
    result.sent += fresh.length;
    return;
  }

  let live = subscriptions;

  for (const reminder of fresh) {
    try {
      if (!(await deps.claim(reminder, deps.now()))) continue;
    } catch (error) {
      console.error("Push claim failed", error);
      result.failed += 1;
      continue;
    }

    const payload: PushPayload = {
      title: reminder.title,
      body: reminder.body,
      url: reminder.url,
      tag: reminder.tag,
    };

    const sends = await Promise.all(
      live.map(async (sub) => {
        try {
          return { sub, outcome: await deps.send(sub, payload) };
        } catch (error) {
          console.error("Push send threw", error);
          return { sub, outcome: "error" as const };
        }
      }),
    );
    const gone = sends.filter((s) => s.outcome === "gone").map((s) => s.sub);
    live = live.filter((sub) => !gone.includes(sub));

    // With no success and no error, every device is gone and there is nowhere left to send.
    if (sends.some((s) => s.outcome === "ok") || !sends.some((s) => s.outcome === "error")) {
      await mark(reminder);
      result.sent += 1;
    } else {
      // At least one transient/unknown error and no success: retry next run.
      result.failed += 1;
      try {
        await deps.release(reminder);
      } catch (error) {
        console.warn("[push] claim release skipped", error);
      }
    }

    for (const sub of gone) {
      try {
        await deps.deleteSubscription(uid, sub.id);
        result.gone += 1;
      } catch (error) {
        console.warn("[push] subscription delete failed", error);
      }
    }
  }
}

export function createFirestoreDeps(): DispatchDeps {
  const { db } = getAdmin();

  const reminderRef = ({ uid, docId }: DueReminder) =>
    db.collection(`users/${uid}/reminders`).doc(docId);

  // The client may delete or reschedule a reminder mid-run; leave those alone.
  const updateIfUnmoved = (reminder: DueReminder, fields: Record<string, number | boolean>) => {
    const ref = reminderRef(reminder);
    return db.runTransaction(async (tx) => {
      const data = (await tx.get(ref)).data();
      if (data?.fireAt === reminder.fireAt) tx.update(ref, fields);
    });
  };

  return {
    now: () => Date.now(),

    async findDueReminders(nowMs: number, limit: number): Promise<DueReminder[]> {
      const snapshot = await db
        .collectionGroup("reminders")
        .where("sent", "==", false)
        .where("fireAt", "<=", nowMs)
        .orderBy("fireAt")
        .limit(limit)
        .get();

      const reminders: DueReminder[] = [];
      for (const doc of snapshot.docs) {
        const uid = doc.ref.parent.parent?.id;
        if (!uid) continue;
        const data = doc.data() ?? {};
        reminders.push({
          uid,
          docId: doc.id,
          taskId: typeof data.taskId === "string" && data.taskId.length > 0 ? data.taskId : doc.id,
          title: typeof data.title === "string" ? data.title : "",
          body: typeof data.body === "string" ? data.body : "",
          url: typeof data.url === "string" ? data.url : "",
          tag: typeof data.tag === "string" ? data.tag : "",
          fireAt: typeof data.fireAt === "number" ? data.fireAt : 0,
        });
      }
      return reminders;
    },

    async getSubscriptions(uid: string): Promise<StoredSubscription[]> {
      const snapshot = await db.collection(`users/${uid}/pushSubscriptions`).get();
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
      return subscriptions;
    },

    send(sub: StoredSubscription, payload: PushPayload): Promise<SendResult> {
      return sendPush(sub, payload);
    },

    claim(reminder: DueReminder, nowMs: number): Promise<boolean> {
      const ref = reminderRef(reminder);
      return db.runTransaction(async (tx) => {
        const data = (await tx.get(ref)).data();
        if (!data || data.sent !== false || data.fireAt !== reminder.fireAt) return false;
        if (typeof data.claimedUntil === "number" && data.claimedUntil > nowMs) return false;
        tx.update(ref, { claimedUntil: nowMs + CLAIM_MS });
        return true;
      });
    },

    release(reminder: DueReminder): Promise<void> {
      return updateIfUnmoved(reminder, { claimedUntil: 0 });
    },

    markSent(reminder: DueReminder, sentAt: number): Promise<void> {
      return updateIfUnmoved(reminder, { sent: true, sentAt });
    },

    async deleteSubscription(uid: string, id: string): Promise<void> {
      await db.collection(`users/${uid}/pushSubscriptions`).doc(id).delete();
    },
  };
}
