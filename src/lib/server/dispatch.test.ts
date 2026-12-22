import { describe, expect, it, vi } from "vitest";
import {
  BATCH_LIMIT,
  STALE_AFTER_MS,
  createFirestoreDeps,
  dispatchDueReminders,
  type DispatchDeps,
  type DueReminder,
  type StoredSubscription,
} from "./dispatch";
import type { PushPayload, SendResult } from "./push";

const NOW = 1_800_000_000_000;

// A one-document Firestore for the transaction tests.
const store = vi.hoisted(() => ({ doc: undefined as Record<string, unknown> | undefined }));
vi.mock("./firebaseAdmin", () => ({
  getAdmin: () => ({
    db: {
      collection: () => ({ doc: () => ({}) }),
      runTransaction: async (fn: (tx: unknown) => unknown) =>
        fn({
          get: async () => ({ data: () => store.doc && { ...store.doc } }),
          update: (_ref: unknown, fields: Record<string, unknown>) =>
            Object.assign(store.doc!, fields),
        }),
    },
  }),
}));

function reminder(overrides: Partial<DueReminder> & { uid: string; taskId: string }): DueReminder {
  return {
    docId: overrides.docId ?? overrides.taskId,
    title: `Title ${overrides.taskId}`,
    body: `Body ${overrides.taskId}`,
    url: `/tasks/${overrides.taskId}`,
    tag: `task-${overrides.taskId}`,
    fireAt: NOW - 1_000,
    ...overrides,
  };
}

function sub(uid: string, id: string): StoredSubscription {
  return {
    uid,
    id,
    endpoint: `https://push.example.com/${uid}/${id}`,
    keys: { p256dh: `p256dh-${id}`, auth: `auth-${id}` },
  };
}

interface HarnessOptions {
  reminders: DueReminder[];
  subscriptions?: Record<string, StoredSubscription[]>;
  send?: (sub: StoredSubscription, payload: PushPayload) => SendResult | Promise<SendResult>;
}

function makeHarness(options: HarnessOptions) {
  const due = options.reminders;
  const subscriptions = new Map<string, StoredSubscription[]>();
  for (const [uid, subs] of Object.entries(options.subscriptions ?? {})) {
    subscriptions.set(uid, [...subs]);
  }
  const sentCalls: Array<{ sub: StoredSubscription; payload: PushPayload }> = [];
  const marked: Array<{ uid: string; docIds: string[]; sentAt: number }> = [];
  const deleted: Array<{ uid: string; id: string }> = [];
  const findCalls: Array<{ nowMs: number; limit: number }> = [];
  const getSubCalls: string[] = [];
  const claimed = new Set<string>();

  const deps: DispatchDeps = {
    now: () => NOW,
    async findDueReminders(nowMs, limit) {
      findCalls.push({ nowMs, limit });
      return due;
    },
    async getSubscriptions(uid) {
      getSubCalls.push(uid);
      return [...(subscriptions.get(uid) ?? [])];
    },
    async send(s, payload) {
      sentCalls.push({ sub: s, payload });
      if (options.send) return options.send(s, payload);
      return "ok";
    },
    async claim(r) {
      const key = `${r.uid}/${r.docId}`;
      if (claimed.has(key)) return false;
      claimed.add(key);
      return true;
    },
    async release(r) {
      claimed.delete(`${r.uid}/${r.docId}`);
    },
    async markSent(r, sentAt) {
      marked.push({ uid: r.uid, docIds: [r.docId], sentAt });
    },
    async deleteSubscription(uid, id) {
      deleted.push({ uid, id });
      const current = subscriptions.get(uid) ?? [];
      subscriptions.set(
        uid,
        current.filter((item) => item.id !== id),
      );
    },
  };

  return { deps, sentCalls, marked, deleted, findCalls, getSubCalls, claimed };
}

function markedTaskIds(marked: Array<{ docIds: string[] }>): string[] {
  return marked.flatMap((entry) => entry.docIds).sort();
}

describe("dispatchDueReminders", () => {
  it("sends each due reminder to all of a user's subscriptions and marks them sent", async () => {
    const r1 = reminder({ uid: "u1", taskId: "t1" });
    const r2 = reminder({ uid: "u1", taskId: "t2", fireAt: NOW - 500 });
    const subs = [sub("u1", "s1"), sub("u1", "s2")];
    const h = makeHarness({ reminders: [r1, r2], subscriptions: { u1: subs } });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 2, sent: 2, stale: 0, gone: 0, failed: 0 });
    expect(h.findCalls).toEqual([{ nowMs: NOW, limit: BATCH_LIMIT }]);
    expect(h.getSubCalls).toEqual(["u1"]);
    expect(h.sentCalls).toHaveLength(4);
    for (const r of [r1, r2]) {
      const calls = h.sentCalls.filter((call) => call.payload.title === r.title);
      expect(calls.map((call) => call.sub.id).sort()).toEqual(["s1", "s2"]);
      expect(calls[0].payload).toEqual({
        title: r.title,
        body: r.body,
        url: r.url,
        tag: r.tag,
      });
    }
    expect(markedTaskIds(h.marked)).toEqual(["t1", "t2"]);
    expect(h.marked.every((entry) => entry.sentAt === NOW)).toBe(true);
    expect(h.deleted).toEqual([]);
  });

  it("marks fresh and stale reminders sent by their document id, not taskId", async () => {
    const fresh = reminder({
      uid: "u1",
      taskId: "t1",
      docId: "t1:b30",
      fireAt: NOW - 500,
    });
    const stale = reminder({
      uid: "u1",
      taskId: "t1",
      docId: "t1:b60",
      fireAt: NOW - STALE_AFTER_MS - 1,
    });
    const h = makeHarness({
      reminders: [fresh, stale],
      subscriptions: { u1: [sub("u1", "s1")] },
    });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 2, sent: 1, stale: 1, gone: 0, failed: 0 });
    expect(markedTaskIds(h.marked)).toEqual(["t1:b30", "t1:b60"]);
  });

  it("marks a reminder sent by docId when the user has no subscriptions", async () => {
    const r = reminder({ uid: "u1", taskId: "t1", docId: "t1:a1700000000000" });
    const h = makeHarness({ reminders: [r], subscriptions: {} });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 1, sent: 1, stale: 0, gone: 0, failed: 0 });
    expect(markedTaskIds(h.marked)).toEqual(["t1:a1700000000000"]);
  });

  it("deletes gone subscriptions once and skips them for the rest of the user's reminders", async () => {
    const r1 = reminder({ uid: "u1", taskId: "t1" });
    const r2 = reminder({ uid: "u1", taskId: "t2", fireAt: NOW - 500 });
    const subs = [sub("u1", "gone-sub"), sub("u1", "live-sub")];
    const h = makeHarness({
      reminders: [r1, r2],
      subscriptions: { u1: subs },
      send: (s) => (s.id === "gone-sub" ? "gone" : "ok"),
    });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 2, sent: 2, stale: 0, gone: 1, failed: 0 });
    expect(h.deleted).toEqual([{ uid: "u1", id: "gone-sub" }]);
    const goneCalls = h.sentCalls.filter((call) => call.sub.id === "gone-sub");
    expect(goneCalls).toHaveLength(1);
    expect(h.sentCalls.filter((call) => call.sub.id === "live-sub")).toHaveLength(2);
    expect(markedTaskIds(h.marked)).toEqual(["t1", "t2"]);
  });

  it("marks stale reminders sent without sending them", async () => {
    const stale = reminder({ uid: "u1", taskId: "stale", fireAt: NOW - STALE_AFTER_MS - 1 });
    const fresh = reminder({ uid: "u1", taskId: "fresh", fireAt: NOW });
    const h = makeHarness({
      reminders: [stale, fresh],
      subscriptions: { u1: [sub("u1", "s1")] },
    });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 2, sent: 1, stale: 1, gone: 0, failed: 0 });
    expect(h.sentCalls).toHaveLength(1);
    expect(h.sentCalls[0].payload.title).toBe(fresh.title);
    expect(markedTaskIds(h.marked)).toEqual(["fresh", "stale"]);
  });

  it("does not send subscriptions at all when every reminder is stale", async () => {
    const stale = reminder({ uid: "u1", taskId: "stale", fireAt: NOW - STALE_AFTER_MS - 1 });
    const h = makeHarness({ reminders: [stale], subscriptions: { u1: [sub("u1", "s1")] } });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 1, sent: 0, stale: 1, gone: 0, failed: 0 });
    expect(h.getSubCalls).toEqual([]);
    expect(h.sentCalls).toEqual([]);
    expect(markedTaskIds(h.marked)).toEqual(["stale"]);
  });

  it("marks a reminder sent when the user has no subscriptions", async () => {
    const r = reminder({ uid: "no-subs", taskId: "t1" });
    const h = makeHarness({ reminders: [r], subscriptions: {} });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 1, sent: 1, stale: 0, gone: 0, failed: 0 });
    expect(h.sentCalls).toEqual([]);
    expect(markedTaskIds(h.marked)).toEqual(["t1"]);
  });

  it("leaves a reminder unsent when every send returns error", async () => {
    const r = reminder({ uid: "u1", taskId: "t1" });
    const h = makeHarness({
      reminders: [r],
      subscriptions: { u1: [sub("u1", "s1"), sub("u1", "s2")] },
      send: () => "error",
    });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 1, sent: 0, stale: 0, gone: 0, failed: 1 });
    expect(h.sentCalls).toHaveLength(2);
    expect(h.marked).toEqual([]);
    expect(h.deleted).toEqual([]);
  });

  it("marks sent when at least one send succeeds despite another returning error", async () => {
    const r = reminder({ uid: "u1", taskId: "t1" });
    const h = makeHarness({
      reminders: [r],
      subscriptions: { u1: [sub("u1", "bad"), sub("u1", "good")] },
      send: (s) => (s.id === "bad" ? "error" : "ok"),
    });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 1, sent: 1, stale: 0, gone: 0, failed: 0 });
    expect(markedTaskIds(h.marked)).toEqual(["t1"]);
  });

  it("handles multiple users independently and counts everything", async () => {
    const reminders = [
      reminder({ uid: "u1", taskId: "u1-ok" }),
      reminder({ uid: "u1", taskId: "u1-stale", fireAt: NOW - STALE_AFTER_MS - 10 }),
      reminder({ uid: "u2", taskId: "u2-fail" }),
      reminder({ uid: "u3", taskId: "u3-nosubs" }),
      reminder({ uid: "u4", taskId: "u4-gone" }),
    ];
    const h = makeHarness({
      reminders,
      subscriptions: {
        u1: [sub("u1", "s1")],
        u2: [sub("u2", "s2")],
        u4: [sub("u4", "s4")],
      },
      send: (s) => {
        if (s.uid === "u2") return "error";
        if (s.uid === "u4") return "gone";
        return "ok";
      },
    });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 5, sent: 3, stale: 1, gone: 1, failed: 1 });
    expect(h.getSubCalls.sort()).toEqual(["u1", "u2", "u3", "u4"]);
    expect(markedTaskIds(h.marked)).toEqual(["u1-ok", "u1-stale", "u3-nosubs", "u4-gone"]);
    expect(h.deleted).toEqual([{ uid: "u4", id: "s4" }]);
  });

  it("fetches subscriptions once per uid even with several reminders", async () => {
    const h = makeHarness({
      reminders: [
        reminder({ uid: "u1", taskId: "t1" }),
        reminder({ uid: "u1", taskId: "t2" }),
        reminder({ uid: "u1", taskId: "t3" }),
      ],
      subscriptions: { u1: [sub("u1", "s1")] },
    });

    await dispatchDueReminders(h.deps);

    expect(h.getSubCalls).toEqual(["u1"]);
    expect(h.sentCalls).toHaveLength(3);
  });

  it("marks a reminder sent when all subscriptions are gone", async () => {
    const h = makeHarness({
      reminders: [reminder({ uid: "u1", taskId: "t1" })],
      subscriptions: { u1: [sub("u1", "s1")] },
      send: () => "gone",
    });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 1, sent: 1, stale: 0, gone: 1, failed: 0 });
    expect(markedTaskIds(h.marked)).toEqual(["t1"]);
    expect(h.deleted).toEqual([{ uid: "u1", id: "s1" }]);
  });

  it("returns zeros when there are no due reminders", async () => {
    const h = makeHarness({ reminders: [] });

    const result = await dispatchDueReminders(h.deps);

    expect(result).toEqual({ reminders: 0, sent: 0, stale: 0, gone: 0, failed: 0 });
    expect(h.marked).toEqual([]);
  });

  it("marks each reminder as soon as it is delivered, without waiting on slow ones", async () => {
    const h = makeHarness({
      reminders: [
        reminder({ uid: "u1", taskId: "t1" }),
        reminder({ uid: "u1", taskId: "t2" }),
        reminder({ uid: "u2", taskId: "t3" }),
      ],
      subscriptions: { u1: [sub("u1", "s1")], u2: [sub("u2", "hangs"), sub("u2", "s2")] },
      send: (s, payload) =>
        s.id === "hangs" || payload.title === "Title t2" ? new Promise<SendResult>(() => {}) : "ok",
    });

    void dispatchDueReminders(h.deps);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(markedTaskIds(h.marked)).toEqual(["t1"]);
    // The second device is sent to even though the first never answers.
    expect(h.sentCalls.map((call) => call.sub.id)).toContain("s2");
  });

  it("keeps going for other users when one user's lookup fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const h = makeHarness({
      reminders: [reminder({ uid: "bad", taskId: "t1" }), reminder({ uid: "u2", taskId: "t2" })],
      subscriptions: { u2: [sub("u2", "s2")] },
    });
    const getSubscriptions = h.deps.getSubscriptions;
    h.deps.getSubscriptions = async (uid) => {
      if (uid === "bad") throw new Error("boom");
      return getSubscriptions(uid);
    };

    await expect(dispatchDueReminders(h.deps)).resolves.toMatchObject({ sent: 1 });
    expect(markedTaskIds(h.marked)).toEqual(["t2"]);
    spy.mockRestore();
  });

  it("sends once when two runs overlap", async () => {
    const h = makeHarness({
      reminders: [reminder({ uid: "u1", taskId: "t1" })],
      subscriptions: { u1: [sub("u1", "s1")] },
    });

    await Promise.all([dispatchDueReminders(h.deps), dispatchDueReminders(h.deps)]);

    expect(h.sentCalls).toHaveLength(1);
  });

  it("releases the claim when every send fails", async () => {
    const h = makeHarness({
      reminders: [reminder({ uid: "u1", taskId: "t1" })],
      subscriptions: { u1: [sub("u1", "s1")] },
      send: () => "error",
    });

    await dispatchDueReminders(h.deps);

    expect(h.claimed.size).toBe(0);
  });
});

describe("Firestore claim and markSent", () => {
  const r = reminder({ uid: "u1", taskId: "t1" });

  it("claims only an unsent, unmoved, unlocked reminder", async () => {
    const deps = createFirestoreDeps();
    store.doc = { sent: false, fireAt: r.fireAt };
    await expect(deps.claim(r, NOW)).resolves.toBe(true);
    expect(store.doc.claimedUntil).toBe(NOW + 120_000);
    await expect(deps.claim(r, NOW)).resolves.toBe(false);
    await deps.release(r);
    await expect(deps.claim(r, NOW)).resolves.toBe(true);
    await expect(deps.claim(r, NOW + 120_001)).resolves.toBe(true);

    for (const doc of [undefined, { sent: true, fireAt: r.fireAt }, { sent: false, fireAt: NOW + 1 }]) {
      store.doc = doc;
      await expect(deps.claim(r, NOW)).resolves.toBe(false);
    }
  });

  it("does not mark a moved or deleted reminder sent", async () => {
    const deps = createFirestoreDeps();
    store.doc = { sent: false, fireAt: NOW + 60_000 };
    await deps.markSent(r, NOW);
    expect(store.doc.sent).toBe(false);

    store.doc = undefined;
    await expect(deps.markSent(r, NOW)).resolves.toBeUndefined();

    store.doc = { sent: false, fireAt: r.fireAt };
    await deps.markSent(r, NOW);
    expect(store.doc).toMatchObject({ sent: true, sentAt: NOW });
  });
});
