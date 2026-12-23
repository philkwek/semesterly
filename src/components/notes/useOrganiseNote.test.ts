import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface ToastOptions {
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
  duration?: number;
}

const toastMock = vi.fn();
const aiPostMock = vi.fn();

vi.mock("@/components/ui", () => ({
  useToast: () => ({ toast: toastMock, dismiss: vi.fn() }),
}));

vi.mock("@/lib/ai/client", () => ({
  aiPost: (...args: unknown[]) => aiPostMock(...args),
  isAbortError: (error: unknown) =>
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError",
}));

const h = vi.hoisted(() => {
  type EffectSlot = {
    kind: "effect";
    deps: unknown[] | undefined;
    create: () => void | (() => void);
    cleanup?: () => void;
    pending: boolean;
  };
  type Slot =
    | { kind: "state"; value: unknown; setter: (next: unknown) => void }
    | { kind: "ref"; ref: { current: unknown } }
    | { kind: "callback"; deps: unknown[] | undefined; value: unknown }
    | { kind: "memo"; deps: unknown[] | undefined; value: unknown }
    | EffectSlot;

  const slots: Slot[] = [];
  let cursor = 0;
  let onChange: (() => void) | null = null;

  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined): boolean => {
    if (!a || !b) return true;
    if (a.length !== b.length) return true;
    return a.some((value, index) => !Object.is(value, b[index]));
  };

  const applyState = (prev: unknown, next: unknown): unknown =>
    typeof next === "function" ? (next as (value: unknown) => unknown)(prev) : next;

  const hooks = {
    useState(initial: unknown) {
      const index = cursor++;
      let slot = slots[index];
      if (!slot) {
        const value =
          typeof initial === "function" ? (initial as () => unknown)() : initial;
        slot = {
          kind: "state",
          value,
          setter: (next: unknown) => {
            const current = slots[index];
            if (!current || current.kind !== "state") return;
            const nextValue = applyState(current.value, next);
            if (Object.is(nextValue, current.value)) return;
            current.value = nextValue;
            onChange?.();
          },
        };
        slots[index] = slot;
      }
      if (slot.kind !== "state") throw new Error("hook order changed");
      return [slot.value, slot.setter];
    },
    useRef(initial: unknown) {
      const index = cursor++;
      let slot = slots[index];
      if (!slot) {
        slot = { kind: "ref", ref: { current: initial } };
        slots[index] = slot;
      }
      if (slot.kind !== "ref") throw new Error("hook order changed");
      return slot.ref;
    },
    useCallback(callback: unknown, deps: unknown[] | undefined) {
      const index = cursor++;
      let slot = slots[index];
      if (!slot || slot.kind !== "callback" || depsChanged(slot.deps, deps)) {
        slot = { kind: "callback", deps, value: callback };
        slots[index] = slot;
      }
      return slot.value;
    },
    useMemo(factory: () => unknown, deps: unknown[] | undefined) {
      const index = cursor++;
      let slot = slots[index];
      if (!slot || slot.kind !== "memo" || depsChanged(slot.deps, deps)) {
        slot = { kind: "memo", deps, value: factory() };
        slots[index] = slot;
      }
      return slot.value;
    },
    useEffect(create: () => void | (() => void), deps?: unknown[]) {
      const index = cursor++;
      let slot = slots[index];
      if (!slot || slot.kind !== "effect") {
        slot = { kind: "effect", deps, create, pending: true };
        slots[index] = slot;
      } else if (depsChanged(slot.deps, deps)) {
        slot.deps = deps;
        slot.create = create;
        slot.pending = true;
      }
    },
  };

  const unmount = () => {
    for (const slot of slots) {
      if (slot && slot.kind === "effect") {
        slot.cleanup?.();
        slot.cleanup = undefined;
        slot.pending = false;
      }
    }
  };

  return {
    hooks,
    beginRender() {
      cursor = 0;
    },
    flushEffects() {
      for (const slot of slots) {
        if (slot && slot.kind === "effect" && slot.pending) {
          slot.pending = false;
          slot.cleanup?.();
          const cleanup = slot.create();
          slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
        }
      }
    },
    unmount,
    reset() {
      unmount();
      slots.length = 0;
      cursor = 0;
    },
    setOnChange(fn: (() => void) | null) {
      onChange = fn;
    },
  };
});

vi.mock("react", () => h.hooks);

import { AI_LIMITS } from "@/lib/ai/contract";
import { useOrganiseNote } from "./useOrganiseNote";
import type { UseOrganiseNoteResult } from "./useOrganiseNote";

let currentTitle = "";
let currentBody = "";
let hook: UseOrganiseNoteResult;

function render(): UseOrganiseNoteResult {
  h.beginRender();
  // The node harness calls the hook once per render.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  hook = useOrganiseNote({
    title: currentTitle,
    body: currentBody,
    setBody: (next) => {
      currentBody = next;
      render();
    },
  });
  h.flushEffects();
  return hook;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function lastToast(): ToastOptions {
  const calls = toastMock.mock.calls;
  return calls[calls.length - 1]?.[0] as ToastOptions;
}

beforeEach(() => {
  h.setOnChange(null);
  h.reset();
  toastMock.mockReset();
  aiPostMock.mockReset();
  currentTitle = "Note title";
  currentBody = "";
  h.setOnChange(render);
});

afterEach(() => {
  h.setOnChange(null);
  h.reset();
});

describe("useOrganiseNote", () => {
  it("ignores blank bodies and reports when there is something to organise", () => {
    currentBody = "   ";
    expect(render().canOrganise).toBe(false);

    currentBody = "Some notes";
    expect(render().canOrganise).toBe(true);
  });

  it("previews the result, applies it on confirm and offers undo", async () => {
    currentBody = "raw notes";
    const initial = render();
    const request = deferred<{ markdown: string }>();
    aiPostMock.mockReturnValueOnce(request.promise);

    const pending = initial.organise();
    render();
    expect(hook.organising).toBe(true);
    expect(aiPostMock).toHaveBeenCalledWith(
      "/api/ai/organise",
      { title: "Note title", body: "raw notes" },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    request.resolve({ markdown: "# Raw notes" });
    await pending;

    expect(currentBody).toBe("raw notes");
    expect(hook.preview).toBe("# Raw notes");
    expect(toastMock).not.toHaveBeenCalled();

    hook.apply();
    expect(currentBody).toBe("# Raw notes");
    expect(hook.preview).toBeNull();
    expect(lastToast()).toMatchObject({
      title: "Note organised",
      duration: 6000,
      action: { label: "Undo" },
    });
    expect(hook.organising).toBe(false);
    expect(hook.undo).not.toBeNull();

    lastToast().action?.onClick();
    expect(currentBody).toBe("raw notes");
    expect(hook.undo).toBeNull();
  });

  it("ignores a second call while one is running", async () => {
    currentBody = "raw notes";
    const initial = render();
    const request = deferred<{ markdown: string }>();
    aiPostMock.mockReturnValueOnce(request.promise);

    const first = initial.organise();
    render();
    await hook.organise();
    expect(aiPostMock).toHaveBeenCalledTimes(1);

    request.resolve({ markdown: "# Raw notes" });
    await first;
    hook.apply();
    expect(currentBody).toBe("# Raw notes");
  });

  it("applies nothing when the body changed while waiting", async () => {
    currentBody = "raw notes";
    const initial = render();
    const request = deferred<{ markdown: string }>();
    aiPostMock.mockReturnValueOnce(request.promise);

    const pending = initial.organise();
    render();
    currentBody = "raw notes, still typing";
    render();

    request.resolve({ markdown: "# Raw notes" });
    await pending;

    expect(currentBody).toBe("raw notes, still typing");
    expect(lastToast().title).toBe("Your note changed, so it wasn't organised");
    expect(hook.undo).toBeNull();
  });

  it("leaves the note alone when the preview is discarded", async () => {
    currentBody = "raw notes";
    aiPostMock.mockResolvedValueOnce({ markdown: "# Raw notes" });
    await render().organise();

    hook.discard();
    expect(hook.preview).toBeNull();
    expect(currentBody).toBe("raw notes");
    expect(hook.undo).toBeNull();
    expect(toastMock).not.toHaveBeenCalled();
  });

  it("applies nothing when the body changed while previewing", async () => {
    currentBody = "raw notes";
    aiPostMock.mockResolvedValueOnce({ markdown: "# Raw notes" });
    await render().organise();

    currentBody = "raw notes, synced from elsewhere";
    render();
    hook.apply();

    expect(currentBody).toBe("raw notes, synced from elsewhere");
    expect(hook.preview).toBeNull();
    expect(lastToast().title).toBe("Your note changed, so it wasn't organised");
  });

  it("says when the note is already organised", async () => {
    currentBody = "raw notes";
    const initial = render();
    const request = deferred<{ markdown: string }>();
    aiPostMock.mockReturnValueOnce(request.promise);

    const pending = initial.organise();
    request.resolve({ markdown: "raw notes" });
    await pending;

    expect(currentBody).toBe("raw notes");
    expect(lastToast().title).toBe("This note is already organised");
    expect(hook.undo).toBeNull();
  });

  it("keeps undo only while the organised result is unchanged", async () => {
    currentBody = "raw notes";
    const initial = render();
    const request = deferred<{ markdown: string }>();
    aiPostMock.mockReturnValueOnce(request.promise);

    const pending = initial.organise();
    request.resolve({ markdown: "# Raw notes" });
    await pending;
    hook.apply();

    const action = lastToast().action;
    currentBody = "# Raw notes, edited again";
    render();
    expect(hook.undo).toBeNull();

    action?.onClick();
    expect(currentBody).toBe("# Raw notes, edited again");
    expect(lastToast().title).toBe(
      "Your note has changed since, so it can't be undone",
    );
  });

  it("refuses a body over the organise limit without sending it", async () => {
    currentBody = "a".repeat(AI_LIMITS.organiseMaxChars + 1);
    const initial = render();
    expect(initial.canOrganise).toBe(true);

    await initial.organise();

    expect(aiPostMock).not.toHaveBeenCalled();
    expect(lastToast().title).toBe("This note is too long to organise");
  });

  it("toasts an error and leaves the body alone", async () => {
    currentBody = "raw notes";
    const initial = render();
    aiPostMock.mockRejectedValueOnce(new Error("gateway broke"));

    await initial.organise();

    expect(currentBody).toBe("raw notes");
    expect(lastToast()).toMatchObject({
      title: "Could not organise note",
      description: "Your note is unchanged. Please try again.",
    });
    expect(hook.organising).toBe(false);
  });

  it("ignores AbortError without a toast", async () => {
    currentBody = "raw notes";
    const initial = render();
    aiPostMock.mockRejectedValueOnce({ name: "AbortError" });

    await initial.organise();

    expect(toastMock).not.toHaveBeenCalled();
    expect(hook.organising).toBe(false);
  });

  it("aborts the request on unmount", async () => {
    currentBody = "raw notes";
    const initial = render();
    const request = deferred<{ markdown: string }>();
    aiPostMock.mockReturnValueOnce(request.promise);

    const pending = initial.organise();
    render();
    const options = aiPostMock.mock.calls[0]?.[2] as { signal: AbortSignal };
    expect(options.signal.aborted).toBe(false);

    h.setOnChange(null);
    h.unmount();
    expect(options.signal.aborted).toBe(true);

    request.resolve({ markdown: "# Raw notes" });
    await pending;
    expect(currentBody).toBe("raw notes");
  });
});
