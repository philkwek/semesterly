"use client";

import { Monitor, Moon, Palette, Sun } from "lucide-react";
import clsx from "clsx";
import { LayoutGroup, motion } from "motion/react";
import { useData } from "@/data/provider";
import { useThemePreference } from "@/hooks/useThemePreference";
import { SPRING_DEFAULT } from "@/lib/motion";
import type { ThemePreference } from "@/lib/themePreference";
import {
  Checkbox,
  Field,
  Tabs,
  useToast,
} from "@/components/ui";
import type { NoteEditingMode, WeekStart } from "@/lib/types";
import { SettingsSection } from "./SettingsSection";

const WEEK_START_OPTIONS: Array<{ value: WeekStart; label: string }> = [
  { value: "monday", label: "Monday" },
  { value: "sunday", label: "Sunday" },
];

const EDITING_MODE_OPTIONS: Array<{ value: NoteEditingMode; label: string }> = [
  { value: "live", label: "Live preview" },
  { value: "plain", label: "Plain Markdown" },
];

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  icon: typeof Monitor;
}> = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

export function CustomisationSection() {
  const data = useData();
  const { toast } = useToast();
  const settings = data.settings;
  const { theme, setTheme } = useThemePreference();

  function handleWeekStart(next: WeekStart) {
    data.updateSettings({ weekStartsOn: next }).catch((error: unknown) => {
      toast({
        title: "Could not save preference",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    });
  }

  function handleEditingMode(next: NoteEditingMode) {
    data.updateSettings({ noteEditingMode: next }).catch((error: unknown) => {
      toast({
        title: "Could not save preference",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    });
  }

  function handleNoteTitleHeading(next: boolean) {
    data.updateSettings({ noteTitleHeading: next }).catch((error: unknown) => {
      toast({
        title: "Could not save preference",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    });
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

  return (
    <SettingsSection
      id="customisation"
      title="Customisation"
      description="Theme, calendar, and notes."
      icon={Palette}
    >
      <div className="px-4 py-4 sm:px-5">
        <Field
          label="Theme"
          hint="Applies to this device. System follows your device appearance."
        >
          <LayoutGroup id="appearance-theme">
            <div
              role="tablist"
              aria-label="Theme"
              className="grid grid-cols-3 gap-2 sm:max-w-sm"
            >
              {THEME_OPTIONS.map((option) => {
                const active = theme === option.value;
                const Icon = option.icon;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTheme(option.value)}
                    className={clsx(
                      "pressable relative flex min-h-[72px] flex-col items-center justify-center gap-2 rounded-xl px-2 py-3 text-[13px] font-medium transition-[color,background-color] duration-200 ease-[var(--ease-out)]",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                      active
                        ? "bg-surface text-text"
                        : "bg-surface-2 text-text-muted ring-1 ring-hairline hover:text-text",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="appearance-theme-ring"
                        transition={SPRING_DEFAULT}
                        className="pointer-events-none absolute inset-0 rounded-xl ring-2 ring-accent"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={clsx(
                        "relative z-10 h-4 w-4 shrink-0",
                        active ? "text-accent" : "text-text-muted",
                      )}
                      aria-hidden="true"
                    />
                    <span className="relative z-10 truncate">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
        </Field>
      </div>

      <div className="border-t-[0.5px] border-hairline px-4 py-4 sm:px-5">
        <Field
          label="Start week on"
          hint="Used by the calendar month grid and week view."
        >
          <Tabs<WeekStart>
            options={WEEK_START_OPTIONS}
            value={settings.weekStartsOn}
            onChange={handleWeekStart}
            ariaLabel="Start week on"
            size="sm"
            className="self-start"
          />
        </Field>
      </div>

      <div className="flex items-center justify-between gap-3 border-t-[0.5px] border-hairline px-4 py-3.5 sm:px-5">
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

      <div className="border-t-[0.5px] border-hairline px-4 py-4 sm:px-5">
        <Field
          label="Note editing"
          hint="Live preview styles your notes as you type. Plain Markdown shows the text with all its symbols."
        >
          <Tabs<NoteEditingMode>
            options={EDITING_MODE_OPTIONS}
            value={settings.noteEditingMode}
            onChange={handleEditingMode}
            ariaLabel="Note editing"
            size="sm"
            className="self-start"
          />
        </Field>
      </div>

      <div className="flex items-center justify-between gap-3 border-t-[0.5px] border-hairline px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-text">Add title to note text</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
            Notes created from a task start with the title as a Markdown heading.
          </p>
        </div>
        <Checkbox
          checked={settings.noteTitleHeading}
          onChange={handleNoteTitleHeading}
          ariaLabel="Add title to note text"
        />
      </div>
    </SettingsSection>
  );
}

export default CustomisationSection;
