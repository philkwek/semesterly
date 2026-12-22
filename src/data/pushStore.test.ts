import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as firestore from "firebase/firestore";
import * as client from "@/lib/push/client";
import type { ReminderDoc } from "@/lib/push/reminders";
import { removeThisDevicePush, syncPushDevice, syncReminderDocs } from "./pushStore";

vi.mock("@/lib/firebase", () => ({ getFirebase: () => ({ db: {} }) }));
vi.mock("firebase/firestore", () => ({
  collection: (...path: unknown[]) => path.at(-1),
  doc: (...path: unknown[]) => path.slice(1).join("/"),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDocs: vi.fn(),
  getDocsFromServer: vi.fn(),
  writeBatch: vi.fn(),
}));
vi.mock("@/lib/push/client", () => ({
  PUSH_DEVICE_KEY: "flag",
  getCurrentSubscription: vi.fn(),
  serializeSubscription: () => ({ endpoint: "e", keys: { p256dh: "p", auth: "a" } }),
  subscriptionDocId: async () => "sub1",
  unsubscribeFromPush: vi.fn(),
}));

const store = new Map<string, string>();
const subscription = { endpoint: "e" } as PushSubscription;

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    removeItem: (key: string) => void store.delete(key),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("syncPushDevice", () => {
  it("clears the flag when the subscription is gone", async () => {
    store.set("flag", "1");
    vi.mocked(client.getCurrentSubscription).mockResolvedValue(null);
    await syncPushDevice("u");
    expect(store.has("flag")).toBe(false);
  });

  it("saves the subscription under the current account only if the flag is set", async () => {
    vi.mocked(client.getCurrentSubscription).mockResolvedValue(subscription);
    await syncPushDevice("u");
    expect(firestore.setDoc).not.toHaveBeenCalled();
    store.set("flag", "1");
    await syncPushDevice("u");
    expect(vi.mocked(firestore.setDoc).mock.calls[0][0]).toBe("users/u/pushSubscriptions/sub1");
  });
});

describe("removeThisDevicePush", () => {
  it("unsubscribes, deletes the document and gives up after 3s", async () => {
    vi.useFakeTimers();
    store.set("flag", "1");
    vi.mocked(client.getCurrentSubscription).mockResolvedValue(subscription);
    vi.mocked(firestore.deleteDoc).mockImplementation(() => new Promise<void>(() => {}));
    const done = removeThisDevicePush("u");
    await vi.advanceTimersByTimeAsync(3000);
    await done;
    expect(client.unsubscribeFromPush).toHaveBeenCalled();
    expect(firestore.deleteDoc).toHaveBeenCalledWith("users/u/pushSubscriptions/sub1");
    expect(store.has("flag")).toBe(false);
  });
});

describe("syncReminderDocs", () => {
  const doc: ReminderDoc = {
    id: "t:b60", taskId: "t", title: "old", body: "", url: "/", tag: "", fireAt: 1, due: "", sent: false,
  };

  it("re-reads before writing so a sent reminder stays sent", async () => {
    const set = vi.fn();
    vi.mocked(firestore.writeBatch).mockReturnValue({ set, delete: vi.fn(), commit: vi.fn() } as never);
    vi.mocked(firestore.getDocsFromServer).mockResolvedValue({
      docs: [{ id: doc.id, data: () => ({ ...doc, sent: true, sentAt: 5 }) }],
    } as never);
    const next = await syncReminderDocs("u", [doc], [{ ...doc, title: "new" }], []);
    expect(set.mock.calls[0][1]).toMatchObject({ title: "new", sent: true, sentAt: 5 });
    expect(next[0].sent).toBe(true);
  });
});
