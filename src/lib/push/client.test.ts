import { afterEach, describe, expect, it, vi } from "vitest";
import {
  remindersToShow,
  showReminderNotification,
  subscriptionDocId,
  urlBase64ToUint8Array,
} from "./client";

describe("urlBase64ToUint8Array", () => {
  it("round-trips a known base64 value", () => {
    const bytes = urlBase64ToUint8Array("aGVsbG8gd29ybGQ");
    expect(Array.from(bytes)).toEqual(Array.from(new TextEncoder().encode("hello world")));
  });

  it("translates url-safe characters and restores padding", () => {
    // 0xfb 0xff 0xfe encodes to "u//+" in standard base64, "u__-" url-safe.
    // Use a value whose base64 contains both - and _ to exercise replacements.
    const raw = new Uint8Array([0xfb, 0xff, 0xfe, 0x3e, 0x3f]);
    const standard = btoa(String.fromCharCode(...raw));
    const urlSafe = standard.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(urlSafe).toMatch(/[-_]/);
    expect(urlSafe.length % 4).not.toBe(0);

    const decoded = urlBase64ToUint8Array(urlSafe);
    expect(Array.from(decoded)).toEqual(Array.from(raw));
  });

  it("accepts input that already has padding", () => {
    const bytes = urlBase64ToUint8Array("aGVsbG8=");
    expect(new TextDecoder().decode(bytes)).toBe("hello");
  });

  it("matches raw bytes of a VAPID-style 65-byte key", () => {
    const keyBytes = new Uint8Array(65);
    for (let i = 0; i < keyBytes.length; i++) keyBytes[i] = (i * 37) % 256;
    const base64 = btoa(String.fromCharCode(...keyBytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const decoded = urlBase64ToUint8Array(base64);
    expect(decoded.length).toBe(65);
    expect(Array.from(decoded)).toEqual(Array.from(keyBytes));
  });
});

describe("subscriptionDocId", () => {
  it("is deterministic for the same endpoint", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc123";
    const first = await subscriptionDocId(endpoint);
    const second = await subscriptionDocId(endpoint);
    expect(first).toBe(second);
  });

  it("is 32 lowercase hex characters", async () => {
    const id = await subscriptionDocId("https://updates.push.services.mozilla.com/wpush/v2/xyz");
    expect(id).toMatch(/^[0-9a-f]{32}$/);
  });

  it("differs for different endpoints", async () => {
    const a = await subscriptionDocId("https://example.com/push/a");
    const b = await subscriptionDocId("https://example.com/push/b");
    expect(a).not.toBe(b);
  });
});

describe("remindersToShow", () => {
  const due = { id: "t:b60", fireAt: 100 };

  it("shows a due reminder once, and again after it is rescheduled", () => {
    const shown: Record<string, true> = {};
    expect(remindersToShow(shown, [due], 200).show).toEqual([due]);
    shown["t:b60@100"] = true;
    expect(remindersToShow(shown, [due], 200).show).toEqual([]);
    expect(remindersToShow(shown, [{ ...due, fireAt: 150 }], 200).show).toHaveLength(1);
  });

  it("does not repeat a reminder stored under the old id-only key", () => {
    const shown: Record<string, true> = { "t:b60": true };
    expect(remindersToShow(shown, [due], 200)).toEqual({ show: [], changed: true });
    expect(shown).toEqual({ "t:b60@100": true });
  });

  it("forgets an old key whose reminder moved into the future", () => {
    const shown: Record<string, true> = { "t:b60": true };
    remindersToShow(shown, [{ ...due, fireAt: 300 }], 200);
    expect(shown).toEqual({});
  });
});

describe("showReminderNotification", () => {
  const reminder = { id: "r", fireAt: 1, title: "T", body: "B", tag: "g", url: "/tasks?task=1" };
  afterEach(() => vi.unstubAllGlobals());

  it("goes through the service worker", async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", {
      serviceWorker: { getRegistration: async () => ({ showNotification }) },
    });
    await expect(showReminderNotification(reminder, () => {})).resolves.toBe(true);
    expect(showNotification).toHaveBeenCalledWith(
      "T",
      expect.objectContaining({ body: "B", tag: "g", data: { url: reminder.url } }),
    );
  });

  it("reports failure instead of throwing where the constructor is not allowed", async () => {
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("Notification", function () {
      throw new TypeError("Illegal constructor");
    });
    await expect(showReminderNotification(reminder, () => {})).resolves.toBe(false);
  });
});
