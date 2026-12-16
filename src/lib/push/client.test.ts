import { describe, expect, it } from "vitest";
import { subscriptionDocId, urlBase64ToUint8Array } from "./client";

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
