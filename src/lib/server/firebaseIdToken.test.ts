import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthUnavailableError, verifyIdToken } from "./firebaseIdToken";

function fakeFetch(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

describe("verifyIdToken", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "test-key"));
  afterEach(() => vi.unstubAllEnvs());

  it("returns the uid for a valid token", async () => {
    const f = fakeFetch(200, { users: [{ localId: "uid-1" }] });
    await expect(verifyIdToken("tok", f)).resolves.toBe("uid-1");
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toContain("accounts:lookup?key=test-key");
    expect(JSON.parse(init.body as string)).toEqual({ idToken: "tok" });
  });

  it("rejects when Firebase rejects the token", async () => {
    await expect(verifyIdToken("bad", fakeFetch(400, { error: {} }))).rejects.toThrow();
  });

  it("tells an outage apart from a rejected token", async () => {
    const timeout = (async () => {
      throw new DOMException("timed out", "TimeoutError");
    }) as typeof fetch;
    for (const f of [timeout, fakeFetch(500, {}), fakeFetch(503, {})]) {
      await expect(verifyIdToken("tok", f)).rejects.toThrow(AuthUnavailableError);
    }
    await expect(verifyIdToken("bad", fakeFetch(400, {}))).rejects.not.toThrow(AuthUnavailableError);
  });

  it("rejects when no user is returned", async () => {
    await expect(verifyIdToken("tok", fakeFetch(200, { users: [] }))).rejects.toThrow();
  });

  it("rejects an empty token or missing API key", async () => {
    await expect(verifyIdToken("", fakeFetch(200, {}))).rejects.toThrow();
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "");
    await expect(verifyIdToken("tok", fakeFetch(200, {}))).rejects.toThrow();
  });
});
