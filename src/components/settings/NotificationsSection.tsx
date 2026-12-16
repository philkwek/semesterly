"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { useAuth, useData } from "@/data/provider";
import { Badge, Button, Field, Select, useToast } from "@/components/ui";
import { getFirebase } from "@/lib/firebase";
import {
  getCurrentSubscription,
  isPushSupported,
  needsHomeScreenInstall,
  serializeSubscription,
  subscribeToPush,
  subscriptionDocId,
  unsubscribeFromPush,
} from "@/lib/push/client";
import {
  deletePushSubscription,
  savePushSubscription,
} from "@/data/pushStore";
import { SettingsSection } from "./SettingsSection";

type PermissionState = NotificationPermission | "unsupported";
type PushStatus =
  | "checking"
  | "unsupported"
  | "needs-install"
  | "signed-out"
  | "unconfigured"
  | "denied"
  | "off"
  | "on";

interface TestPushResponse {
  sent?: number;
  gone?: number;
  failed?: number;
  error?: string;
}

const NOTIFY_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: "Off" },
  { value: 15, label: "15 minutes before" },
  { value: 60, label: "1 hour before" },
  { value: 180, label: "3 hours before" },
  { value: 1440, label: "1 day before" },
];

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Please try again.";
}

export function NotificationsSection() {
  const auth = useAuth();
  const data = useData();
  const { toast } = useToast();
  const settings = data.settings;
  const uid = auth.mode === "firebase" ? auth.user?.uid ?? null : null;
  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  const [permission, setPermission] = useState<PermissionState>(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const [requesting, setRequesting] = useState(false);
  const [status, setStatus] = useState<PushStatus>("checking");
  const [pushBusy, setPushBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);

  const notifyOptions = NOTIFY_OPTIONS.some(
    (option) => option.value === settings.notifyMinutesBefore,
  )
    ? NOTIFY_OPTIONS
    : [
        ...NOTIFY_OPTIONS,
        {
          value: settings.notifyMinutesBefore,
          label: `${settings.notifyMinutesBefore} minutes before`,
        },
      ];

  useEffect(() => {
    let cancelled = false;

    async function detect() {
      if (!isPushSupported()) {
        if (!cancelled) setStatus("unsupported");
        return;
      }
      if (needsHomeScreenInstall()) {
        if (!cancelled) setStatus("needs-install");
        return;
      }
      if (auth.mode !== "firebase" || !uid) {
        if (!cancelled) setStatus("signed-out");
        return;
      }
      if (!vapidKey) {
        if (!cancelled) setStatus("unconfigured");
        return;
      }

      const currentPermission =
        typeof Notification === "undefined" ? "unsupported" : Notification.permission;
      if (!cancelled) setPermission(currentPermission);
      if (currentPermission === "denied") {
        if (!cancelled) setStatus("denied");
        return;
      }

      const subscription = await getCurrentSubscription();
      if (cancelled) return;
      if (!subscription) {
        setEndpoint(null);
        setStatus("off");
        return;
      }

      setEndpoint(subscription.endpoint);
      setStatus("on");

      // Refresh lastSeenAt and repair a missing subscription doc.
      try {
        const serialized = serializeSubscription(subscription);
        const id = await subscriptionDocId(serialized.endpoint);
        await savePushSubscription(uid, id, serialized);
      } catch (error) {
        console.warn("[push] could not refresh push subscription", error);
      }
    }

    void detect();
    return () => {
      cancelled = true;
    };
  }, [auth.mode, uid, vapidKey]);

  function handleNotifyChange(next: number) {
    data.updateSettings({ notifyMinutesBefore: next }).catch((error: unknown) => {
      toast({
        title: "Could not save reminder setting",
        description: errorMessage(error),
      });
    });
  }

  async function requestPermission() {
    if (typeof Notification === "undefined") {
      setPermission("unsupported");
      return;
    }
    setRequesting(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") {
        toast({
          title: "Notifications enabled",
          description: "You'll get reminders while Semesterly is open.",
        });
      } else if (result === "denied") {
        toast({
          title: "Notifications blocked",
          description: "You can allow them again in your browser site settings.",
        });
      }
    } catch {
      toast({
        title: "Could not request notification permission",
        description: "Your browser didn't show the permission prompt. Please try again.",
      });
    } finally {
      setRequesting(false);
    }
  }

  function handleEnablePush() {
    if (!vapidKey || auth.mode !== "firebase" || !uid) return;
    const targetUid = uid;
    setPushBusy(true);
    // subscribeToPush runs directly inside the click gesture; iOS requires it.
    void (async () => {
      try {
        const sub = await subscribeToPush(vapidKey);
        const id = await subscriptionDocId(sub.endpoint);
        await savePushSubscription(targetUid, id, sub);
        const nextPermission =
          typeof Notification === "undefined" ? "unsupported" : Notification.permission;
        setPermission(nextPermission);
        setEndpoint(sub.endpoint);
        setStatus("on");
        toast({
          title: "Push notifications on",
          description: "This device will get deadline reminders even when Semesterly is closed.",
        });
      } catch (error) {
        const nextPermission =
          typeof Notification === "undefined" ? "unsupported" : Notification.permission;
        setPermission(nextPermission);
        if (nextPermission === "denied") setStatus("denied");
        toast({
          title: "Could not turn on push notifications",
          description: errorMessage(error),
        });
      } finally {
        setPushBusy(false);
      }
    })();
  }

  function handleDisablePush() {
    if (auth.mode !== "firebase" || !uid) return;
    const targetUid = uid;
    const previousEndpoint = endpoint;
    setPushBusy(true);
    void (async () => {
      try {
        const removedEndpoint = await unsubscribeFromPush();
        const targetEndpoint = removedEndpoint ?? previousEndpoint;
        if (targetEndpoint) {
          const id = await subscriptionDocId(targetEndpoint);
          await deletePushSubscription(targetUid, id);
        }
        setEndpoint(null);
        setStatus("off");
        toast({
          title: "Push notifications off",
          description: "This device won't get deadline reminders while Semesterly is closed.",
        });
      } catch (error) {
        toast({
          title: "Could not turn off push notifications",
          description: errorMessage(error),
        });
      } finally {
        setPushBusy(false);
      }
    })();
  }

  async function handleTestPush() {
    if (auth.mode !== "firebase" || !uid) return;
    setTesting(true);
    try {
      const token = await getFirebase().auth.currentUser?.getIdToken();
      if (!token) {
        toast({
          title: "Could not send test notification",
          description: "Sign in again and retry.",
        });
        return;
      }

      const response = await fetch("/api/push/test", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      let payload: TestPushResponse | null = null;
      try {
        payload = (await response.json()) as TestPushResponse;
      } catch {
        payload = null;
      }

      if (response.status === 503) {
        toast({
          title: "Push notifications aren't available yet.",
          description: payload?.error,
        });
        return;
      }
      if (response.status === 401) {
        toast({
          title: "Could not send test notification",
          description: payload?.error ?? "Sign in again and retry.",
        });
        return;
      }
      if (response.status === 404) {
        toast({
          title: "This device isn't connected for push notifications",
          description: payload?.error ?? "Turn push notifications off, then on again.",
        });
        return;
      }
      if (!response.ok) {
        toast({
          title: "Could not send test notification",
          description: payload?.error ?? "Please try again.",
        });
        return;
      }

      const sent = typeof payload?.sent === "number" ? payload.sent : 0;
      const gone = typeof payload?.gone === "number" ? payload.gone : 0;
      const failed = typeof payload?.failed === "number" ? payload.failed : 0;

      if (sent > 0) {
        toast({
          title: "Test notification sent",
          description:
            failed > 0
              ? `Delivered to ${sent} ${sent === 1 ? "device" : "devices"}; ${failed} failed.`
              : `Delivered to ${sent} ${sent === 1 ? "device" : "devices"}.`,
        });
      } else {
        let description = "Turn on push notifications for this device first.";
        if (gone > 0) description = "There was an error with enabling push notifications. Turn it off, then on again.";
        else if (failed > 0) description = "The notification couldn't be delivered. Please try again.";
        toast({ title: "No test notification sent", description });
      }
    } catch (error) {
      toast({
        title: "Could not send test notification",
        description: errorMessage(error),
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <SettingsSection
      id="notifications"
      title="Notifications"
      description="Deadline reminders and push notifications."
      icon={BellRing}
    >
      <div className="px-4 py-4 sm:px-5">
        <Field
          label="Notify me before deadlines"
          htmlFor="notify-before"
          hint="Get reminders on devices with push notifications turned on, or in this browser while Semesterly is open. Choose Off to disable."
        >
          <Select
            id="notify-before"
            value={String(settings.notifyMinutesBefore)}
            onChange={(e) => handleNotifyChange(Number(e.target.value))}
            wrapperClassName="sm:max-w-xs"
          >
            {notifyOptions.map((option) => (
              <option key={option.value} value={String(option.value)}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-3 rounded-xl bg-surface-2 px-3.5 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-text">Push notifications</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                {status === "checking" && "Checking this device…"}
                {status === "unsupported" &&
                  "This browser doesn't support push notifications. Reminders still work while Semesterly is open."}
                {status === "needs-install" &&
                  "Add Semesterly to your Home Screen to get reminders on iPhone: tap Share, then Add to Home Screen, then open it from the icon."}
                {status === "signed-out" && "Sign in to get reminders on this device."}
                {status === "unconfigured" && "Push notifications aren't available yet."}
                {status === "denied" &&
                  "Notifications are blocked. Allow them in your browser settings to turn push reminders back on."}
                {status === "off" &&
                  "Get deadline reminders on this device even when Semesterly is closed."}
                {status === "on" &&
                  "Deadline reminders are on for this device."}
              </p>
            </div>
            {status === "off" && <Badge tone="neutral">Off</Badge>}
            {status === "on" && <Badge tone="success">On</Badge>}
            {status === "denied" && <Badge tone="danger">Blocked</Badge>}
            {status === "unconfigured" && <Badge tone="neutral">Not set up</Badge>}
            {status === "signed-out" && <Badge tone="neutral">Sign in</Badge>}
            {status === "needs-install" && <Badge tone="neutral">Home Screen</Badge>}
            {status === "unsupported" && <Badge tone="neutral">Unavailable</Badge>}
            {status === "checking" && <Badge tone="neutral">Checking</Badge>}
          </div>

          {status === "off" && (
            <div>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<BellRing className="h-4 w-4" aria-hidden="true" />}
                loading={pushBusy}
                onClick={handleEnablePush}
              >
                Turn on for this device
              </Button>
            </div>
          )}

          {status === "on" && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<BellRing className="h-4 w-4" aria-hidden="true" />}
                loading={testing}
                onClick={handleTestPush}
              >
                Send test notification
              </Button>
              <Button
                variant="ghost"
                size="sm"
                loading={pushBusy}
                onClick={handleDisablePush}
              >
                Turn off for this device
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-3 rounded-xl bg-surface-2 px-3.5 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-text">
                Browser notifications
              </p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                Reminders show while Semesterly is open in this browser.
              </p>
            </div>
            {permission === "granted" ? (
              <Badge tone="success">Allowed</Badge>
            ) : permission === "denied" ? (
              <Badge tone="danger">Blocked</Badge>
            ) : permission === "default" ? (
              <Badge tone="neutral">Not asked</Badge>
            ) : (
              <Badge tone="neutral">Unsupported</Badge>
            )}
          </div>

          {permission === "default" && (
            <div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<BellRing className="h-4 w-4" aria-hidden="true" />}
                loading={requesting}
                onClick={requestPermission}
              >
                Enable notifications
              </Button>
            </div>
          )}
          {permission === "granted" && settings.notifyMinutesBefore > 0 && (
            <p className="text-xs leading-relaxed text-text-muted">
              Browser notifications are on.
            </p>
          )}
          {permission === "denied" && (
            <p className="text-xs leading-relaxed text-text-muted">
              Notifications are blocked for this site. Allow them in your
              browser settings to turn reminders back on.
            </p>
          )}
          {permission === "unsupported" && (
            <p className="text-xs leading-relaxed text-text-muted">
              This browser does not support notifications.
            </p>
          )}
        </div>
      </div>
    </SettingsSection>
  );
}

export default NotificationsSection;
