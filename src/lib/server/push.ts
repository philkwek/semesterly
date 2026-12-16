// Server-side Web Push sender. VAPID credentials come from env and are only
// read lazily (never at module top level), so imports are safe without config.

import { sendNotification, setVapidDetails, WebPushError } from "web-push";

export interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
}

export type SendResult = "ok" | "gone" | "error";

interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

function readVapidConfig(): VapidConfig | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  if (publicKey.length === 0 || privateKey.length === 0) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@example.com";
  return { subject, publicKey, privateKey };
}

export function isPushConfigured(): boolean {
  return readVapidConfig() !== null;
}

let vapidConfigured = false;

function ensureVapidDetails(): boolean {
  if (vapidConfigured) return true;
  const config = readVapidConfig();
  if (!config) return false;
  try {
    setVapidDetails(config.subject, config.publicKey, config.privateKey);
  } catch (error) {
    console.error("Failed to configure Web Push VAPID details", error);
    return false;
  }
  vapidConfigured = true;
  return true;
}

export async function sendPush(
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: PushPayload,
): Promise<SendResult> {
  if (!ensureVapidDetails()) {
    console.error("Push send skipped: Web Push is not configured");
    return "error";
  }

  try {
    await sendNotification(sub, JSON.stringify(payload), {
      TTL: 60 * 60,
      urgency: "high",
    });
    return "ok";
  } catch (error) {
    if (
      error instanceof WebPushError &&
      (error.statusCode === 404 || error.statusCode === 410)
    ) {
      return "gone";
    }
    console.error("Push send failed", error);
    return "error";
  }
}
