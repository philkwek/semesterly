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
  Tabs,
  useToast,
} from "@/components/ui";
import type { NoteEditingMode, NoteHeadingFont, WeekStart } from "@/lib/types";
import { SettingsSection } from "./SettingsSection";

const WEEK_START_OPTIONS: Array<{ value: WeekStart; label: string }> = [
  { value: "monday", label: "Monday" },
  { value: "sunday", label: "Sunday" },
];

const EDITING_MODE_OPTIONS: Array<{ value: NoteEditingMode; label: string }> = [
  { value: "live", label: "Live preview" },
  { value: "plain", label: "Plain Markdown" },
];

const NOTE_HEADING_FONT_OPTIONS: Array<{ value: NoteHeadingFont; label: string }> = [
  { value: "mono", label: "Mono" },
  { value: "sans", label: "Sans" },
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

function SettingText({ title, description }: { title: string; description: string }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[15px] font-medium text-text">{title}</p>
      <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
        {description}
      </p>
    </div>
  );
}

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

  function handleNoteHeadingFont(next: NoteHeadingFont) {
    data.updateSettings({ noteHeadingFont: next }).catch((error: unknown) => {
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
        <SettingText
          title="Theme"
          description="Applies to this device. System follows your device appearance."
        />
        <div className="mt-3">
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
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t-[0.5px] border-hairline px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <SettingText
          title="Start week on"
          description="Used by the calendar month grid and week view."
        />
        <Tabs<WeekStart>
          options={WEEK_START_OPTIONS}
          value={settings.weekStartsOn}
          onChange={handleWeekStart}
          ariaLabel="Start week on"
          size="sm"
          className="shrink-0 self-end sm:self-auto"
        />
      </div>

      <div className="flex items-center justify-between gap-3 border-t-[0.5px] border-hairline px-4 py-3.5 sm:px-5">
        <SettingText
          title="Show weekends"
          description="Include Saturday and Sunday in the week view."
        />
        <Checkbox
          checked={settings.showWeekends}
          onChange={handleShowWeekends}
          ariaLabel="Show weekends"
        />
      </div>

      <div className="flex flex-col gap-3 border-t-[0.5px] border-hairline px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <SettingText
          title="Note editing"
          description="Live preview styles your notes as you type. Plain Markdown shows the text with all its symbols."
        />
        <Tabs<NoteEditingMode>
          options={EDITING_MODE_OPTIONS}
          value={settings.noteEditingMode}
          onChange={handleEditingMode}
          ariaLabel="Note editing"
          size="sm"
          className="shrink-0 self-end sm:self-auto"
        />
      </div>

      <div className="flex flex-col gap-3 border-t-[0.5px] border-hairline px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <SettingText
          title="Note heading font"
          description="Used for note titles and Markdown headings."
        />
        <Tabs<NoteHeadingFont>
          options={NOTE_HEADING_FONT_OPTIONS}
          value={settings.noteHeadingFont}
          onChange={handleNoteHeadingFont}
          ariaLabel="Note heading font"
          size="sm"
          className="shrink-0 self-end sm:self-auto"
        />
      </div>

      <div className="flex items-center justify-between gap-3 border-t-[0.5px] border-hairline px-4 py-3.5 sm:px-5">
        <SettingText
          title="Add title to note text"
          description="Notes created from a task start with the title as a Markdown heading."
        />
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
