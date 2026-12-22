"use client";

import { useState } from "react";
import clsx from "clsx";
import { Plus, X } from "lucide-react";
import { Button, Collapse, NumberInput, Select } from "@/components/ui";
import { KIND_META } from "@/lib/colors";
import {
  MAX_REMINDERS,
  TASK_KINDS,
  type ReminderByKind,
  type TaskKind,
  type TypeReminderSetting,
} from "@/lib/types";
import {
  REMINDER_PRESETS,
  addReminderOffset,
  customReminderMinutes,
  formatOffset,
  type ReminderUnit,
} from "./reminderFormat";

const CHIP_BASE =
  "pressable inline-flex h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ease-[var(--ease-out)] " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9";

const CHIP_ACTIVE = "border-transparent bg-ink text-ink-fg";
const CHIP_IDLE =
  "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text";

const PRESET_CHIP =
  "pressable inline-flex h-11 items-center rounded-full border border-border bg-surface px-3 text-xs font-medium text-text-muted transition-colors ease-[var(--ease-out)] " +
  "hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9";

const ADD_BUTTON =
  "pressable inline-flex h-11 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-xs font-medium text-text-muted transition-colors ease-[var(--ease-out)] " +
  "hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9";

const REMOVE_CHIP =
  "pressable inline-flex h-11 items-center gap-1.5 rounded-full border border-border bg-surface pl-3 pr-2 text-[13px] font-medium text-text transition-colors ease-[var(--ease-out)] " +
  "hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9";

const UNIT_OPTIONS: { value: ReminderUnit; label: string }[] = [
  { value: "minutes", label: "Minutes" },
  { value: "hours", label: "Hours" },
  { value: "days", label: "Days" },
];

export interface ReminderTimesPickerProps {
  reminders: ReminderByKind;
  onChange: (next: ReminderByKind) => void;
}

/**
 * Per-task-type reminder switches plus, for each enabled type, its reminder
 * lead times (max 3) with remove and add controls.
 */
export function ReminderTimesPicker({ reminders, onChange }: ReminderTimesPickerProps) {
  const anyEnabled = TASK_KINDS.some((kind) => reminders[kind]?.enabled ?? false);

  function updateKind(kind: TaskKind, patch: Partial<TypeReminderSetting>) {
    onChange({
      ...reminders,
      [kind]: { ...reminders[kind], ...patch },
    });
  }

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Remind me about task types">
        {TASK_KINDS.map((kind) => {
          const meta = KIND_META[kind];
          const Icon = meta.icon;
          const active = reminders[kind]?.enabled ?? false;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={active}
              onClick={() => updateKind(kind, { enabled: !active })}
              className={clsx(CHIP_BASE, active ? CHIP_ACTIVE : CHIP_IDLE)}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {meta.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-col">
        {TASK_KINDS.map((kind) => {
          const setting = reminders[kind];
          return (
            <Collapse key={kind} open={setting?.enabled ?? false}>
              <ReminderKindRow
                kind={kind}
                offsets={setting?.offsets ?? []}
                onUpdate={(patch) => updateKind(kind, patch)}
              />
            </Collapse>
          );
        })}
      </div>

      {!anyEnabled && (
        <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
          No reminders. Pick a task type above to get reminded.
        </p>
      )}
    </div>
  );
}

interface ReminderKindRowProps {
  kind: TaskKind;
  offsets: number[];
  onUpdate: (patch: Partial<TypeReminderSetting>) => void;
}

function ReminderKindRow({ kind, offsets, onUpdate }: ReminderKindRowProps) {
  const label = KIND_META[kind].label;
  const [addOpen, setAddOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customAmount, setCustomAmount] = useState("");
  const [customUnit, setCustomUnit] = useState<ReminderUnit>("minutes");
  const [error, setError] = useState<string | null>(null);

  const canAdd = offsets.length < MAX_REMINDERS;
  const availablePresets = REMINDER_PRESETS.filter(
    (preset) => !offsets.includes(preset.minutes),
  );

  function resetCustom() {
    setCustomOpen(false);
    setCustomAmount("");
    setCustomUnit("minutes");
    setError(null);
  }

  function closeAdd() {
    setAddOpen(false);
    resetCustom();
  }

  function addMinutes(minutes: number) {
    onUpdate({ offsets: addReminderOffset(offsets, minutes) });
    closeAdd();
  }

  function handleCustomSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minutes = customReminderMinutes(customAmount, customUnit);
    if (minutes === null) {
      setError("Enter a whole number above 0.");
      return;
    }
    if (offsets.includes(minutes)) {
      setError("That reminder is already set.");
      return;
    }
    addMinutes(minutes);
  }

  return (
    <div className="border-t border-hairline py-3">
      <div className="flex items-start gap-3">
        <span className="w-[84px] shrink-0 pt-3 text-[13px] font-medium leading-tight text-text sm:pt-2">
          {label}
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {offsets.map((offset) => (
            <button
              key={offset}
              type="button"
              aria-label={`Remove ${formatOffset(offset)} reminder for ${label}`}
              onClick={() =>
                onUpdate({ offsets: offsets.filter((value) => value !== offset) })
              }
              className={REMOVE_CHIP}
            >
              <span>{formatOffset(offset)}</span>
              <X className="h-3.5 w-3.5 shrink-0 text-text-faint" aria-hidden="true" />
            </button>
          ))}
          {offsets.length === 0 && (
            <span className="text-[13px] text-text-muted">No reminders</span>
          )}
          {canAdd && (
            <button
              type="button"
              aria-expanded={addOpen}
              aria-label={`Add reminder for ${label}`}
              onClick={() => (addOpen ? closeAdd() : setAddOpen(true))}
              className={ADD_BUTTON}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Add
            </button>
          )}
        </div>
      </div>

      <div className="sm:pl-24">
        <Collapse open={addOpen && canAdd}>
          <div className="flex flex-col gap-2 pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {availablePresets.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  aria-label={`Add ${preset.label} reminder for ${label}`}
                  onClick={() => addMinutes(preset.minutes)}
                  className={PRESET_CHIP}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                aria-expanded={customOpen}
                aria-label={`Custom reminder for ${label}`}
                onClick={() => {
                  setCustomOpen((value) => !value);
                  setError(null);
                }}
                className={PRESET_CHIP}
              >
                Custom…
              </button>
            </div>

            <Collapse open={customOpen}>
              <form onSubmit={handleCustomSubmit} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <NumberInput
                    min={1}
                    step={1}
                    value={customAmount.trim() === "" ? null : Number(customAmount)}
                    onChange={(next) => {
                      setCustomAmount(next === null ? "" : String(next));
                      if (error) setError(null);
                    }}
                    placeholder="e.g. 2"
                    ariaLabel={`Custom reminder amount for ${label}`}
                    invalid={error !== null}
                    className="h-11 w-20 sm:h-9"
                  />
                  <div className="w-[7.5rem]">
                    <Select
                      value={customUnit}
                      onChange={(next) => {
                        setCustomUnit(next);
                        if (error) setError(null);
                      }}
                      options={UNIT_OPTIONS}
                      ariaLabel={`Custom reminder unit for ${label}`}
                      className="h-11 sm:h-9"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    aria-label={`Add custom reminder for ${label}`}
                  >
                    Add
                  </Button>
                </div>
                {error && (
                  <p role="alert" className="text-xs leading-snug text-danger">
                    {error}
                  </p>
                )}
              </form>
            </Collapse>
          </div>
        </Collapse>
      </div>
    </div>
  );
}

export default ReminderTimesPicker;
