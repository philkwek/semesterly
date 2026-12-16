"use client";

import { useEffect, useRef, useState } from "react";
import { BellRing, Check, Monitor, Moon, Palette, Pipette, Sun } from "lucide-react";
import clsx from "clsx";
import { useData } from "@/data/provider";
import {
  Badge,
  Button,
  Checkbox,
  Field,
  Select,
  useToast,
} from "@/components/ui";
import { ACCENT_PRESETS, applyAccent, hexToOklch, normalizeAccent } from "@/lib/accent";
import { SettingsSection } from "./SettingsSection";

type ThemeOption = "system" | "light" | "dark";
type PermissionState = NotificationPermission | "unsupported";

const THEME_STORAGE_KEY = "semesterly:theme";

const THEME_OPTIONS: Array<{
  value: ThemeOption;
  label: string;
  icon: typeof Monitor;
}> = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

const NOTIFY_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: "Off" },
  { value: 15, label: "15 minutes before" },
  { value: 60, label: "1 hour before" },
  { value: 180, label: "3 hours before" },
  { value: 1440, label: "1 day before" },
];

export function AppearanceSection() {
  const data = useData();
  const { toast } = useToast();
  const settings = data.settings;

  const [permission, setPermission] = useState<PermissionState>(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const [requesting, setRequesting] = useState(false);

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

  function handleTheme(next: ThemeOption) {
    try {
      if (next === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
      else window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // localStorage may be unavailable (private mode); settings still persist.
    }
    data.updateSettings({ theme: next }).catch((error: unknown) => {
      toast({
        title: "Could not save theme",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    });
  }

  // ----- accent -----
  const accent = normalizeAccent(settings.accentColor);
  const isCustomAccent = accent !== null && !ACCENT_PRESETS.some((p) => p.value === accent);
  const saveTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    },
    [],
  );

  function saveAccent(next: string | null) {
    data.updateSettings({ accentColor: next }).catch((error: unknown) => {
      applyAccent(settings.accentColor);
      toast({
        title: "Could not save accent colour",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    });
  }

  function handleAccentPreset(next: string | null) {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    applyAccent(next);
    saveAccent(next);
  }

  // The native colour picker fires on every drag step: preview instantly,
  // save once the user settles.
  function handleAccentCustom(value: string) {
    const next = normalizeAccent(value);
    if (!next) return;
    applyAccent(next);
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      saveAccent(next);
    }, 400);
  }

  function handleShowWeekends(next: boolean) {
    data.updateSettings({ showWeekends: next }).catch((error: unknown) => {
      toast({
        title: "Could not save preference",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    });
  }

  function handleNotifyChange(next: number) {
    data.updateSettings({ notifyMinutesBefore: next }).catch((error: unknown) => {
      toast({
        title: "Could not save reminder setting",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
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
          description: "You will get deadline reminders while Semesterly is open.",
        });
      } else if (result === "denied") {
        toast({
          title: "Notifications blocked",
          description: "You can allow them again in your browser site settings.",
        });
      }
    } catch {
      toast({ title: "Could not request notification permission" });
    } finally {
      setRequesting(false);
    }
  }

  return (
    <SettingsSection
      id="appearance"
      title="Appearance"
      description="Theme, accent colour, week view and deadline reminders."
      icon={Palette}
    >
      <div className="px-4 py-4 sm:px-5">
        <Field label="Theme" hint="System follows your device appearance.">
          <div
            role="tablist"
            aria-label="Theme"
            className="grid grid-cols-3 gap-2 sm:max-w-sm"
          >
            {THEME_OPTIONS.map((option) => {
              const active = settings.theme === option.value;
              const Icon = option.icon;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleTheme(option.value)}
                  className={clsx(
                    "pressable flex min-h-[72px] flex-col items-center justify-center gap-2 rounded-xl px-2 py-3 text-[13px] font-medium transition-[color,background-color,box-shadow] duration-200 ease-[var(--ease-out)]",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    active
                      ? "bg-surface text-text ring-2 ring-accent"
                      : "bg-surface-2 text-text-muted ring-1 ring-hairline hover:text-text",
                  )}
                >
                  <Icon
                    className={clsx(
                      "h-4 w-4 shrink-0",
                      active ? "text-accent" : "text-text-muted",
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{option.label}</span>
                </button>
              );
            })}
          </div>
        </Field>
      </div>

      <div className="px-4 py-4 sm:px-5">
        <Field
          label="Accent colour"
          hint="Marks today, the current week, progress and selection. Saved to your account."
        >
          <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-2.5">
            {ACCENT_PRESETS.map((preset) => {
              const active = accent === preset.value;
              return (
                <button
                  key={preset.label}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={preset.value === null ? `${preset.label} (default)` : preset.label}
                  title={preset.label}
                  onClick={() => handleAccentPreset(preset.value)}
                  className={clsx(
                    "relative flex h-11 w-11 items-center justify-center rounded-full transition-transform duration-150 ease-[var(--ease-out)] active:scale-90",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={clsx(
                      "flex h-8 w-8 items-center justify-center rounded-full shadow-[inset_0_0_0_0.5px_var(--hairline)] transition-shadow",
                      active && "ring-2 ring-text ring-offset-2 ring-offset-surface",
                    )}
                    style={{ backgroundColor: preset.swatch }}
                  >
                    {active && (
                      <Check className={clsx("h-4 w-4", checkTone(preset.swatch))} strokeWidth={3} />
                    )}
                  </span>
                </button>
              );
            })}

            <label
              title="Custom colour"
              className={clsx(
                "relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition-transform duration-150 ease-[var(--ease-out)] active:scale-90",
                "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-text has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface",
              )}
            >
              <input
                type="color"
                value={accent ?? ACCENT_PRESETS[0].swatch}
                onChange={(e) => handleAccentCustom(e.target.value)}
                aria-label="Custom accent colour"
                role="radio"
                aria-checked={isCustomAccent}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              <span
                aria-hidden="true"
                className={clsx(
                  "pointer-events-none flex h-8 w-8 items-center justify-center rounded-full",
                  isCustomAccent
                    ? "ring-2 ring-text ring-offset-2 ring-offset-surface"
                    : "bg-surface-2 text-text-muted shadow-[inset_0_0_0_0.5px_var(--hairline)]",
                )}
                style={isCustomAccent && accent ? { backgroundColor: accent } : undefined}
              >
                {isCustomAccent ? (
                  <Check className={clsx("h-4 w-4", checkTone(accent))} strokeWidth={3} />
                ) : (
                  <Pipette className="h-4 w-4" />
                )}
              </span>
            </label>
          </div>
          {isCustomAccent && accent && (
            <p className="num mt-1 text-xs text-text-muted">Custom · {accent.toUpperCase()}</p>
          )}
        </Field>
      </div>

      <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-text">Show weekends</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
            Include Saturday and Sunday in the week view.
          </p>
        </div>
        <Checkbox
          checked={settings.showWeekends}
          onChange={handleShowWeekends}
          ariaLabel="Show weekends"
        />
      </div>

      <div className="flex flex-col gap-4 px-4 py-4 sm:px-5">
        <Field
          label="Notify me before deadlines"
          htmlFor="notify-before"
          hint="Reminders are sent as browser notifications while the app is open. Choose Off to disable."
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

        <div className="flex flex-col gap-3 rounded-xl bg-surface-2 px-3.5 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-text">
                Browser notifications
              </p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                Deadline reminders appear while Semesterly is open in a tab.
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
              Notifications are allowed. You will be reminded before deadlines.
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

/** Check mark colour that stays visible on a given swatch. */
function checkTone(hex: string): string {
  return hexToOklch(hex).l > 0.75 ? "text-black/75" : "text-white";
}

export default AppearanceSection;
