// Client-side Firestore helpers for Web Push.
// Layout (under the signed-in user's own subtree, allowed by firestore.rules):
//   users/{uid}/pushSubscriptions/{id}  { endpoint, keys: { p256dh, auth }, userAgent, createdAt, lastSeenAt }
//   users/{uid}/reminders/{id}          ReminderDoc (id = `${taskId}:b${minutes}` / `${taskId}:a${fireAt}`; legacy docs use taskId)

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  setDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import type { ReminderDiff, ReminderDoc } from "@/lib/push/reminders";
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

export async function loadReminders(uid: string): Promise<ReminderDoc[]> {
  const { db } = getFirebase();
  const snapshot = await getDocs(remindersRef(db, uid));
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

  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_LIMIT)) {
      if (op.kind === "set") {
        batch.set(reminderRef(db, uid, op.reminder.id), clean(op.reminder));
      } else {
        batch.delete(reminderRef(db, uid, op.id));
      }
    }
    await batch.commit();
  }
}
