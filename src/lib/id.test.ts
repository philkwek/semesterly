import { afterEach, describe, expect, it, vi } from "vitest";
import { newId } from "@/lib/id";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("newId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns a UUID v4-shaped string", () => {
    const id = newId();
    expect(typeof id).toBe("string");
    expect(id).toMatch(UUID_V4);
  });

  it("returns unique ids", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newId()));
    expect(ids.size).toBe(500);
  });

  it("falls back to random bytes when crypto.randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", {});
    const id = newId();
    expect(id).toMatch(UUID_V4);
  });

  it("uses crypto.getRandomValues in the fallback when available", () => {
    let calls = 0;
    vi.stubGlobal("crypto", {
      getRandomValues(arr: Uint8Array) {
        calls++;
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 16 + 1) & 0xff;
        return arr;
      },
    });
    const id = newId();
    expect(calls).toBe(1);
    expect(id).toMatch(UUID_V4);
    expect(newId()).toBe(id);
  });
});
