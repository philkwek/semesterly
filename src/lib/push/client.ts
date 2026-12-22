// Browser-only helpers for Web Push (VAPID) subscriptions on the installed PWA.
// Safe to import during SSR: nothing touches window/navigator at module evaluation time.

/** URL of the push-only service worker. */
export const SW_URL = "/sw.js";

/**
 * localStorage flag meaning "this device has an active push subscription".
 * Used to know whether a device-level unsubscribe should be attempted.
 */
export const PUSH_DEVICE_KEY = "semesterly:push-device";

/** Serialized shape persisted by the backend for a push subscription. */
export interface SerializedSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** True when the browser exposes the service worker, Push, and Notification APIs. */
export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** True on iPhone/iPad/iPod, including iPadOS which reports a desktop Mac UA. */
export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

/** True when the app is running as an installed/standalone PWA. */
export function isStandalone(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/**
 * True on iOS before the app has been added to the home screen. iOS only allows
 * Web Push for home-screen PWAs, so the UI should prompt to install first.
 */
export function needsHomeScreenInstall(): boolean {
  return isIOS() && !isStandalone();
}

/**
 * Decodes a URL-safe base64 VAPID public key into the bytes PushManager expects.
 * Adds missing padding and translates the URL-safe alphabet before atob.
 */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = globalThis.atob(normalized);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Registers the push-only service worker at the root scope. Returns null when the
 * browser does not support push/service workers.
 */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isPushSupported()) return null;
  return navigator.serviceWorker.register(SW_URL, {
    scope: "/",
    updateViaCache: "none",
  });
}

/**
 * Returns the current push subscription for this device, or null when unsupported,
 * unregistered, or not subscribed. Uses getRegistration (never serviceWorker.ready)
 * so it resolves immediately even when no worker is active.
 */
export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration(SW_URL);
    if (!registration) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/**
 * Converts a PushSubscription to the plain JSON shape stored by the backend.
 * Throws if the subscription is missing its encryption keys.
 */
export function serializeSubscription(sub: PushSubscription): SerializedSubscription {
  const json = sub.toJSON();
  const endpoint = json.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    throw new Error("Push subscription is missing endpoint or keys");
  }
  return { endpoint, keys: { p256dh, auth } };
}

/**
 * Requests notification permission and creates (or reuses) a push subscription.
 * Must be called from a user gesture. Registers the worker, waits for it to be
 * ready, sets the device flag, and returns the serialized subscription.
 */
export async function subscribeToPush(vapidPublicKey: string): Promise<SerializedSubscription> {
  if (!isPushSupported()) {
    throw new Error("Push notifications are not supported in this browser");
  }

  // Ask for permission FIRST, before any other await: iOS/WebKit only shows the
  // prompt while the tap's user activation is still live.
  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    throw new Error("Notification permission was not granted");
  }

  await registerServiceWorker();
  const registration = await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }

  try {
    localStorage.setItem(PUSH_DEVICE_KEY, "1");
  } catch {
    // Storage may be unavailable (private mode); the subscription still works.
  }

  return serializeSubscription(subscription);
}

/**
 * Unsubscribes the current push subscription and clears the device flag.
 * Returns the endpoint that was removed, or null if there was no subscription.
 */
export async function unsubscribeFromPush(): Promise<string | null> {
  const subscription = await getCurrentSubscription();
  let endpoint: string | null = null;

  if (subscription) {
    endpoint = subscription.endpoint;
    try {
      await subscription.unsubscribe();
    } catch {
      // Still clear the local flag so the UI does not stay stuck subscribed.
    }
  }

  try {
    localStorage.removeItem(PUSH_DEVICE_KEY);
  } catch {
    // Ignore storage failures.
  }

  return endpoint;
}

/**
 * Stable document id for a subscription: first 32 hex chars of SHA-256(endpoint).
 * The endpoint is the natural unique key, so this avoids storing it as a doc id.
 */
export async function subscriptionDocId(endpoint: string): Promise<string> {
  const data = new TextEncoder().encode(endpoint);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 16; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export interface InAppReminder {
  id: string;
  fireAt: number;
  title: string;
  body: string;
  tag: string;
  url: string;
}

export function notifiedKey(reminder: Pick<InAppReminder, "id" | "fireAt">): string {
  return `${reminder.id}@${reminder.fireAt}`;
}

// Older versions stored the id alone; those move to `id@fireAt` so they do not fire again.
export function remindersToShow<T extends Pick<InAppReminder, "id" | "fireAt">>(
  shown: Record<string, true>,
  reminders: T[],
  now: number,
): { show: T[]; changed: boolean } {
  const show: T[] = [];
  let changed = false;
  for (const reminder of reminders) {
    const key = notifiedKey(reminder);
    if (shown[reminder.id]) {
      delete shown[reminder.id];
      // A fire time still ahead means it was rescheduled since it was shown.
      if (reminder.fireAt <= now) shown[key] = true;
      changed = true;
    }
    if (reminder.fireAt <= now && !shown[key]) show.push(reminder);
  }
  return { show, changed };
}

/** Shows a notification from the open app. Resolves false when the browser would not. */
export async function showReminderNotification(
  reminder: InAppReminder,
  onClick: () => void,
): Promise<boolean> {
  const options = { body: reminder.body, tag: reminder.tag, icon: "/icons/icon-192.png" };
  try {
    // Android Chrome only allows notifications through the service worker.
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.showNotification(reminder.title, {
        ...options,
        data: { url: reminder.url },
      });
      return true;
    }
  } catch {
    // No active worker yet: try the constructor.
  }
  try {
    const notification = new Notification(reminder.title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
      onClick();
    };
    return true;
  } catch {
    return false;
  }
}
