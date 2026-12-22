import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendNotification } from "web-push";
import { sendPush } from "./push";

vi.mock("web-push", () => ({
  sendNotification: vi.fn(),
  setVapidDetails: vi.fn(),
  WebPushError: class extends Error {},
}));

const SUB = { endpoint: "https://push.example.com/x", keys: { p256dh: "p", auth: "a" } };
const send = vi.mocked(sendNotification);

describe("sendPush", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "public");
    vi.stubEnv("VAPID_PRIVATE_KEY", "private");
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("gives up on an endpoint that never answers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockReturnValue(new Promise(() => {}));
    let outcome: string | undefined;
    void sendPush(SUB, { title: "t" }).then((value) => (outcome = value));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(outcome).toBe("error");
    expect(send.mock.calls[0][2]).toMatchObject({ timeout: 10_000 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps a push for 12 hours and clears its timer", async () => {
    send.mockResolvedValue({ statusCode: 201, body: "", headers: {} });
    await expect(sendPush(SUB, { title: "t" })).resolves.toBe("ok");
    expect(send.mock.lastCall?.[2]).toMatchObject({ TTL: 43_200 });
    expect(vi.getTimerCount()).toBe(0);
  });
});
