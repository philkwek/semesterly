// Client-side Firestore helpers for Web Push.
// Layout (under the signed-in user's own subtree, allowed by firestore.rules):
//   users/{uid}/pushSubscriptions/{id}  { endpoint, keys: { p256dh, auth }, userAgent, createdAt, lastSeenAt }
//   users/{uid}/reminders/{id}          ReminderDoc (id = `${taskId}:b${minutes}` / `${taskId}:a${fireAt}`; legacy docs use taskId)

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  setDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import {
  PUSH_DEVICE_KEY,
  getCurrentSubscription,
  serializeSubscription,
  subscriptionDocId,
  unsubscribeFromPush,
} from "@/lib/push/client";
import { diffReminders, type ReminderDiff, type ReminderDoc } from "@/lib/push/reminders";
import { clean } from "./firestoreStore";

const BATCH_LIMIT = 450;

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

function subscriptionRef(db: Firestore, uid: string, id: string) {
  return doc(db, "users", uid, "pushSubscriptions", id);
}

function remindersRef(db: Firestore, uid: string) {
  return collection(db, "users", uid, "reminders");
}

function reminderRef(db: Firestore, uid: string, id: string) {
  return doc(db, "users", uid, "reminders", id);
}

export async function savePushSubscription(
  uid: string,
  id: string,
  sub: PushSubscriptionInput,
): Promise<void> {
  const { db } = getFirebase();
  const now = new Date().toISOString();
  const userAgent =
    typeof navigator !== "undefined" && typeof navigator.userAgent === "string"
      ? navigator.userAgent
      : undefined;
  await setDoc(
    subscriptionRef(db, uid, id),
    clean({
      endpoint: sub.endpoint,
      keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      userAgent,
      createdAt: now,
      lastSeenAt: now,
    }),
    { merge: true },
  );
}

export async function deletePushSubscription(uid: string, id: string): Promise<void> {
  const { db } = getFirebase();
  await deleteDoc(subscriptionRef(db, uid, id));
}

const SIGN_OUT_PUSH_TIMEOUT_MS = 3000;

function clearDeviceFlag(): void {
  try {
    localStorage.removeItem(PUSH_DEVICE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

/** Best effort before sign-out: stop this device getting the account's pushes. */
export async function removeThisDevicePush(uid: string): Promise<void> {
  const cleanup = async () => {
    const sub = await getCurrentSubscription();
    if (!sub) return;
    const id = await subscriptionDocId(sub.endpoint);
    await Promise.allSettled([deletePushSubscription(uid, id), unsubscribeFromPush()]);
  };
  await Promise.race([
    cleanup().catch((error: unknown) => console.warn("[push] sign-out cleanup failed", error)),
    new Promise((resolve) => setTimeout(resolve, SIGN_OUT_PUSH_TIMEOUT_MS)),
  ]);
  clearDeviceFlag();
}

/** Keeps the device flag and the stored subscription true to what the browser has. */
export async function syncPushDevice(uid: string | null): Promise<void> {
  const sub = await getCurrentSubscription();
  if (!sub) {
    clearDeviceFlag();
    return;
  }
  if (!uid || localStorage.getItem(PUSH_DEVICE_KEY) !== "1") return;
  await savePushSubscription(uid, await subscriptionDocId(sub.endpoint), serializeSubscription(sub));
}

export async function loadReminders(uid: string): Promise<ReminderDoc[]> {
  const { db } = getFirebase();
  // The server marks reminders sent, so a cached copy goes stale.
  const online = typeof navigator === "undefined" || navigator.onLine !== false;
  const read = online ? getDocsFromServer : getDocs;
  const snapshot = await read(remindersRef(db, uid));
  return snapshot.docs.map((d) => {
    const data = d.data() as Partial<ReminderDoc>;
    return {
      id: d.id,
      taskId: data.taskId ?? d.id,
      title: data.title ?? "",
      body: data.body ?? "",
      url: data.url ?? "/tasks",
      tag: data.tag ?? "",
      fireAt: typeof data.fireAt === "number" ? data.fireAt : 0,
      due: data.due ?? "",
      sent: data.sent === true,
      sentAt: data.sentAt ?? null,
    };
  });
}

export async function applyReminderDiff(
  uid: string,
  diff: ReminderDiff,
): Promise<void> {
  const upserts = diff.upsert ?? [];
  const removes = diff.remove ?? [];
  if (upserts.length === 0 && removes.length === 0) return;

  const { db } = getFirebase();
  type Op =
    | { kind: "set"; reminder: ReminderDoc }
    | { kind: "delete"; id: string };

  const ops: Op[] = [
    ...upserts.map((reminder): Op => ({ kind: "set", reminder })),
    ...removes.map((id): Op => ({ kind: "delete", id })),
  ];

  // Queue every batch before awaiting, or offline only the first is stored.
  const batches = [];
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_LIMIT)) {
      if (op.kind === "set") {
        batch.set(reminderRef(db, uid, op.reminder.id), clean(op.reminder));
      } else {
        batch.delete(reminderRef(db, uid, op.id));
      }
    }
    batches.push(batch);
  }
  await Promise.all(batches.map((batch) => batch.commit()));
}

// Re-reads before writing: the server may have marked a reminder sent since `existing` was loaded.
export async function syncReminderDocs(
  uid: string,
  existing: ReminderDoc[],
  desired: ReminderDoc[],
  retryable: ReminderDoc[],
): Promise<ReminderDoc[]> {
  const stale = diffReminders(desired, existing, retryable);
  if (stale.upsert.length === 0 && stale.remove.length === 0) return existing;

  const fresh = await loadReminders(uid);
  const diff = diffReminders(desired, fresh, retryable);
  await applyReminderDiff(uid, diff);

  const removed = new Set(diff.remove);
  const next = new Map(
    fresh.filter((reminder) => !removed.has(reminder.id)).map((r) => [r.id, r] as const),
  );
  for (const reminder of diff.upsert) next.set(reminder.id, reminder);
  return Array.from(next.values());
}
