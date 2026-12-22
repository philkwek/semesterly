import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as firestore from "firebase/firestore";
import { emptyData, type BackendSnapshot } from "./backend";
import { FirestoreBackend } from "./firestoreStore";

vi.mock("@/lib/firebase", () => ({ getFirebase: () => ({ db: {} }) }));
vi.mock("firebase/firestore", () => ({
  collection: (...path: unknown[]) => path.at(-1),
  doc: (...path: unknown[]) => path.at(-1),
  onSnapshot: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDocsFromServer: vi.fn(),
  writeBatch: vi.fn(),
}));

type Listener = { next: (s: unknown) => void; error: (e: Error) => void };
const listeners = new Map<string, Listener>();
const never = () => new Promise<void>(() => {});

beforeEach(() => {
  listeners.clear();
  vi.mocked(firestore.onSnapshot).mockImplementation(((
    ref: string,
    _options: unknown,
    next: Listener["next"],
    error: Listener["error"],
  ) => {
    listeners.set(ref, { next, error });
    return () => {};
  }) as never);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const NAMES = ["semesters", "modules", "tasks", "rules", "slots", "canvasPending", "notes"];
const send = (name: string, docs: object[], fromCache: boolean, changes = docs.length) =>
  listeners.get(name)!.next({
    metadata: { fromCache },
    docs: docs.map((data, i) => ({ id: `${name}${i}`, data: () => data })),
    docChanges: () => Array(changes),
  });
const sendSettings = (data: object | undefined, fromCache: boolean) =>
  listeners.get("settings")!.next({
    metadata: { fromCache },
    exists: () => data !== undefined,
    data: () => data,
  });

function subscribe() {
  const seen: BackendSnapshot[] = [];
  new FirestoreBackend("u").subscribe((data) => seen.push(data));
  return seen;
}

describe("FirestoreBackend.subscribe", () => {
  it("is synced only once every listener is confirmed by the server", () => {
    const seen = subscribe();
    NAMES.forEach((name) => send(name, name === "tasks" ? [{}] : [], true));
    sendSettings({}, true);
    expect(seen.at(-1)?.synced).toBe(false);
    NAMES.forEach((name) => send(name, name === "tasks" ? [{}] : [], false, 0));
    expect(seen.at(-1)?.synced).toBe(false);
    sendSettings({}, false);
    expect(seen.at(-1)?.synced).toBe(true);
    const count = seen.length;
    send("tasks", [{}], false, 0); // only hasPendingWrites changed
    sendSettings({}, false);
    expect(seen).toHaveLength(count);
  });

  it("waits when an empty cache may not be an empty account", () => {
    const seen = subscribe();
    NAMES.forEach((name) => send(name, [], true));
    sendSettings(undefined, true);
    expect(seen).toHaveLength(0);
    NAMES.forEach((name) => send(name, [], false));
    sendSettings(undefined, false);
    expect(seen.at(-1)?.synced).toBe(true);
  });

  it("loads a cached account that has no notes", () => {
    const seen = subscribe();
    NAMES.forEach((name) => send(name, [], true));
    sendSettings({ onboarded: true }, true);
    expect(seen).toHaveLength(1);
  });

  it("stays not ready when settings fail with no known value", () => {
    const seen = subscribe();
    listeners.get("settings")!.error(new Error("x"));
    NAMES.forEach((name) => send(name, name === "tasks" ? [{}] : [], false));
    expect(seen).toHaveLength(0);
  });

  it("keeps the last value when a listener fails and stops being synced", () => {
    const seen = subscribe();
    NAMES.forEach((name) => send(name, name === "tasks" ? [{}] : [], false));
    sendSettings({ onboarded: true }, false);
    listeners.get("tasks")!.error(new Error("x"));
    listeners.get("settings")!.error(new Error("x"));
    expect(seen.at(-1)?.tasks).toHaveLength(1);
    expect(seen.at(-1)?.settings.onboarded).toBe(true);
    expect(seen.at(-1)?.synced).toBe(false);
  });
});

describe("FirestoreBackend writes", () => {
  const task = { id: "t" };

  it("settles once queued when offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    vi.mocked(firestore.setDoc).mockImplementation(never);
    await expect(new FirestoreBackend("u").put("tasks", task)).resolves.toBeUndefined();
  });

  it("settles after 5s without an answer, and still throws an earlier rejection", async () => {
    vi.useFakeTimers();
    vi.mocked(firestore.setDoc).mockImplementation(never);
    const slow = new FirestoreBackend("u").put("tasks", task);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(slow).resolves.toBeUndefined();
    vi.mocked(firestore.setDoc).mockRejectedValueOnce(new Error("denied"));
    await expect(new FirestoreBackend("u").put("tasks", task)).rejects.toThrow("denied");
  });

  it("waits for the server when saving note text", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    vi.mocked(firestore.setDoc).mockImplementation(never);
    vi.mocked(firestore.updateDoc).mockImplementation(never);
    let settled = false;
    const done = () => (settled = true);
    void new FirestoreBackend("u").put("notes", task, true).then(done);
    void new FirestoreBackend("u").patchNote("n", { body: "x" }).then(done);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(settled).toBe(false);
  });

  it("queues every batch before awaiting any", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const commit = vi.fn(never);
    vi.mocked(firestore.writeBatch).mockReturnValue({ set: vi.fn(), delete: vi.fn(), commit } as never);
    const ids = Array.from({ length: 1000 }, (_, i) => String(i));
    await new FirestoreBackend("u").removeMany("tasks", ids);
    expect(commit).toHaveBeenCalledTimes(3);
  });

  it("refuses to replace everything without the server's list", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    await expect(new FirestoreBackend("u").replaceAll(emptyData())).rejects.toThrow(/nothing was changed/);
    vi.stubGlobal("navigator", { onLine: true });
    vi.mocked(firestore.getDocsFromServer).mockRejectedValue(new Error("unavailable"));
    await expect(new FirestoreBackend("u").replaceAll(emptyData())).rejects.toThrow(/nothing was changed/);
    expect(firestore.writeBatch).not.toHaveBeenCalled();
    expect(firestore.setDoc).not.toHaveBeenCalled();
  });
});
