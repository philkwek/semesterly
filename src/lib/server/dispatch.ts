// Deadline reminder dispatch orchestration. Pure logic with injected
// dependencies so it can be unit tested without Firebase or Web Push.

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
  /** Marks reminder documents (by doc id) as sent. */
  markSent(uid: string, docIds: string[], sentAt: number): Promise<void>;
  deleteSubscription(uid: string, id: string): Promise<void>;
}

export const STALE_AFTER_MS = 6 * 60 * 60_000;
export const BATCH_LIMIT = 200;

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

  for (const [uid, reminders] of byUid) {
    const staleDocIds: string[] = [];
    const fresh: DueReminder[] = [];
    for (const reminder of reminders) {
      if (reminder.fireAt < now - STALE_AFTER_MS) staleDocIds.push(reminder.docId);
      else fresh.push(reminder);
    }

    if (staleDocIds.length > 0) {
      await deps.markSent(uid, staleDocIds, now);
      result.stale += staleDocIds.length;
    }
    if (fresh.length === 0) continue;

    const subscriptions = await deps.getSubscriptions(uid);
    if (subscriptions.length === 0) {
      // No devices to deliver to: mark sent so we don't retry forever.
      await deps.markSent(
        uid,
        fresh.map((reminder) => reminder.docId),
        now,
      );
      result.sent += fresh.length;
      continue;
    }

    const live: StoredSubscription[] = [...subscriptions];
    const deliveredDocIds: string[] = [];

    for (const reminder of fresh) {
      const payload: PushPayload = {
        title: reminder.title,
        body: reminder.body,
        url: reminder.url,
        tag: reminder.tag,
      };

      let anyOk = false;
      let anyError = false;

      for (const sub of [...live]) {
        let outcome: SendResult;
        try {
          outcome = await deps.send(sub, payload);
        } catch (error) {
          console.error("Push send threw", error);
          outcome = "error";
        }

        if (outcome === "ok") {
          anyOk = true;
        } else if (outcome === "gone") {
          const index = live.findIndex((item) => item.id === sub.id);
          if (index !== -1) live.splice(index, 1);
          await deps.deleteSubscription(uid, sub.id);
          result.gone += 1;
        } else {
          anyError = true;
        }
      }

      if (anyOk) {
        deliveredDocIds.push(reminder.docId);
        result.sent += 1;
      } else if (!anyError) {
        // Every remaining subscription was gone; there is nowhere left to send.
        deliveredDocIds.push(reminder.docId);
        result.sent += 1;
      } else {
        // At least one transient/unknown error and no success: retry next run.
        result.failed += 1;
      }
    }

    if (deliveredDocIds.length > 0) {
      await deps.markSent(uid, deliveredDocIds, now);
    }
  }

  return result;
}

export function createFirestoreDeps(): DispatchDeps {
  const { db } = getAdmin();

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

    async markSent(uid: string, docIds: string[], sentAt: number): Promise<void> {
      if (docIds.length === 0) return;
      // Independent updates, not one batch: the client may delete a reminder
      // (task done/removed) mid-run, and one NOT_FOUND must not fail the rest,
      // which would re-send every push in the batch on the next run.
      const results = await Promise.allSettled(
        docIds.map((docId) =>
          db.collection(`users/${uid}/reminders`).doc(docId).update({ sent: true, sentAt }),
        ),
      );
      for (const r of results) {
        if (r.status === "rejected") console.warn("[push] markSent skipped", r.reason);
      }
    },

    async deleteSubscription(uid: string, id: string): Promise<void> {
      await db.collection(`users/${uid}/pushSubscriptions`).doc(id).delete();
    },
  };
}
