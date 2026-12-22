import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutosaveController, combineAutosaveStatus } from "./autosaveController";

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error?: unknown) => void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (error?: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function settle(): Promise<void> {
  for (let index = 0; index < 5; index += 1) {
    await Promise.resolve();
  }
}

function makeSaveSpy() {
  const saves: Array<{ value: string; deferred: Deferred }> = [];
  const onSave = (value: string): Promise<void> => {
    const next = deferred();
    saves.push({ value, deferred: next });
    return next.promise;
  };
  return { saves, onSave };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AutosaveController", () => {
  it("debounces saves and tracks dirty, saving and saved", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({
      value: "",
      onSave,
      delay: 800,
    });

    expect(controller.getSnapshot()).toEqual({ draft: "", status: "idle" });

    controller.setDraft("hello");
    expect(controller.getSnapshot()).toEqual({ draft: "hello", status: "dirty" });
    expect(saves).toEqual([]);

    await vi.advanceTimersByTimeAsync(799);
    expect(saves).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    expect(saves.map((save) => save.value)).toEqual(["hello"]);
    expect(controller.getSnapshot()).toEqual({ draft: "hello", status: "saving" });

    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "hello", status: "saved" });
  });

  it("flushes immediately and does not fire the pending timer twice", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave, delay: 800 });

    controller.setDraft("now");
    controller.flush();
    expect(saves.map((save) => save.value)).toEqual(["now"]);
    expect(controller.getSnapshot().status).toBe("saving");

    await vi.advanceTimersByTimeAsync(2000);
    expect(saves).toHaveLength(1);

    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot().status).toBe("saved");
  });

  it("never lets an older save mark newer typing as saved", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("a");
    controller.flush();
    controller.setDraft("ab");
    controller.flush();

    expect(saves.map((save) => save.value)).toEqual(["a", "ab"]);

    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saving" });
    expect(saves).toHaveLength(2);

    saves[1].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saved" });
  });

  it("saves the newer draft again when an older save resolves first", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("a");
    controller.flush();
    controller.setDraft("ab");
    expect(controller.getSnapshot().status).toBe("dirty");

    saves[0].deferred.resolve();
    await settle();

    expect(saves.map((save) => save.value)).toEqual(["a", "ab"]);
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saving" });

    saves[1].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saved" });
  });

  it("keeps the draft on error and saves again on retry or the next edit", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("x");
    controller.flush();
    saves[0].deferred.reject(new Error("nope"));
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "x", status: "error" });

    await vi.advanceTimersByTimeAsync(2000);
    expect(saves).toHaveLength(1);

    controller.retry();
    expect(controller.getSnapshot().status).toBe("saving");
    expect(saves.map((save) => save.value)).toEqual(["x", "x"]);

    saves[1].deferred.reject(new Error("still nope"));
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "x", status: "error" });

    controller.setDraft("xy");
    expect(controller.getSnapshot()).toEqual({ draft: "xy", status: "dirty" });
    await vi.advanceTimersByTimeAsync(800);
    expect(saves.map((save) => save.value)).toEqual(["x", "x", "xy"]);

    saves[2].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "xy", status: "saved" });
  });

  it("shows offline when navigator.onLine is false and saved once the promise resolves", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("offline text");
    controller.flush();

    expect(saves.map((save) => save.value)).toEqual(["offline text"]);
    expect(controller.getSnapshot()).toEqual({
      draft: "offline text",
      status: "offline",
    });

    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({
      draft: "offline text",
      status: "saved",
    });
  });

  it("does not let a pending offline save block a later save", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("a");
    controller.flush();
    expect(controller.getSnapshot().status).toBe("offline");

    controller.setDraft("ab");
    controller.flush();

    expect(saves.map((save) => save.value)).toEqual(["a", "ab"]);
    expect(controller.getSnapshot().status).toBe("offline");

    saves[1].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saved" });

    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saved" });
  });

  it("adopts external value changes when there are no unsaved edits", () => {
    const { onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "a", onSave });

    expect(controller.getSnapshot()).toEqual({ draft: "a", status: "idle" });
    controller.setValue("b");
    expect(controller.getSnapshot()).toEqual({ draft: "b", status: "idle" });
    controller.setValue("b");
    expect(controller.getSnapshot()).toEqual({ draft: "b", status: "idle" });
  });

  it("keeps the draft while dirty and ignores the echo of an older save", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("typed");
    controller.setValue("from elsewhere");
    expect(controller.getSnapshot()).toEqual({ draft: "typed", status: "dirty" });

    controller.flush();
    controller.setDraft("typed more");
    controller.setValue("typed");
    expect(controller.getSnapshot().draft).toBe("typed more");

    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({
      draft: "typed more",
      status: "saving",
    });
    expect(saves.map((save) => save.value)).toEqual(["typed", "typed more"]);

    saves[1].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({
      draft: "typed more",
      status: "saved",
    });
  });

  it("adopts the echo of the latest save without resetting saved status", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("fresh");
    controller.flush();
    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "fresh", status: "saved" });

    controller.setValue("fresh");
    expect(controller.getSnapshot()).toEqual({ draft: "fresh", status: "saved" });
  });

  it("adopts the prop on re-show even when externalValue is stale from an own save", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "A", onSave });

    controller.setDraft("B");
    controller.flush();
    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "B", status: "saved" });

    // Same as the original externalValue: an own-save echo never ran before
    // Activity hid the page, then the note was changed elsewhere back to A.
    controller.setValue("A");
    expect(controller.getSnapshot()).toEqual({ draft: "A", status: "idle" });
  });

  it("ignores a superseded save echo after a newer save has completed", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("a");
    controller.flush();
    controller.setDraft("ab");
    controller.flush();

    saves[1].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saved" });

    controller.setValue("a");
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saved" });

    saves[0].deferred.resolve();
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "ab", status: "saved" });
  });

  it("adopts a later remote value equal to a superseded save once settled", async () => {
    for (const [first, second] of [
      [0, 1],
      [1, 0],
    ]) {
      const { saves, onSave } = makeSaveSpy();
      const controller = new AutosaveController({ value: "", onSave });

      controller.setDraft("a");
      controller.flush();
      controller.setDraft("ab");
      controller.flush();
      saves[first].deferred.resolve();
      await settle();
      saves[second].deferred.resolve();
      await settle();

      controller.setValue("ab");
      controller.setValue("a");
      expect(controller.getSnapshot().draft).toBe("a");
    }
  });

  it("forgets superseded values when a stale save fails last", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });

    controller.setDraft("a");
    controller.flush();
    controller.setDraft("ab");
    controller.flush();
    saves[1].deferred.resolve();
    await settle();
    saves[0].deferred.reject(new Error("late"));
    await settle();

    controller.setValue("ab");
    controller.setValue("a");
    expect(controller.getSnapshot().draft).toBe("a");
  });

  it("keeps unsaved text through an error even when the external value changes", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "old", onSave });

    controller.setDraft("mine");
    controller.flush();
    saves[0].deferred.reject(new Error("failed"));
    await settle();
    expect(controller.getSnapshot()).toEqual({ draft: "mine", status: "error" });

    controller.setValue("external");
    expect(controller.getSnapshot()).toEqual({ draft: "mine", status: "error" });
  });

  it("stops notifying listeners after dispose", async () => {
    const { saves, onSave } = makeSaveSpy();
    const controller = new AutosaveController({ value: "", onSave });
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);

    controller.setDraft("a");
    expect(listener).toHaveBeenCalledTimes(1);

    controller.dispose();
    saves[0]?.deferred.resolve();
    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

describe("combineAutosaveStatus", () => {
  it("prefers error, then in-progress/offline, then saved", () => {
    expect(combineAutosaveStatus("error", "saved")).toBe("error");
    expect(combineAutosaveStatus("saved", "error")).toBe("error");
    expect(combineAutosaveStatus("error", "offline")).toBe("error");

    expect(combineAutosaveStatus("offline", "saved")).toBe("offline");
    expect(combineAutosaveStatus("saved", "offline")).toBe("offline");
    expect(combineAutosaveStatus("saving", "saved")).toBe("saving");
    expect(combineAutosaveStatus("dirty", "saved")).toBe("dirty");

    expect(combineAutosaveStatus("saved", "idle")).toBe("saved");
    expect(combineAutosaveStatus("idle", "idle")).toBe("idle");
  });
});
