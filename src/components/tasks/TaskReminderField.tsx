"use client";

import { useId, useState } from "react";
import clsx from "clsx";
import { format } from "date-fns";
import { Bell, BellRing, CalendarClock, Plus, Timer, X } from "lucide-react";
import {
  Button,
  DatePicker,
  Menu,
  NumberInput,
  Select,
  TimePicker,
} from "@/components/ui";
import type { MenuItem, SelectOption } from "@/components/ui";
import { combineDateTime } from "@/lib/dates";
import {
  MAX_REMINDERS,
  type ISODateTime,
  type TaskReminder,
  type TaskReminderItem,
  type TypeReminderSetting,
} from "@/lib/types";
import {
  addReminderItem,
  defaultReminderAt,
  defaultReminderItems,
  formatBeforeMinutes,
  hasReminderItem,
  isReminderItemPast,
  minutesFromAmount,
  reminderItemKey,
  summarizeReminder,
  type BeforeUnit,
} from "./reminderFormat";

const MODE_OPTIONS: SelectOption<TaskReminder["mode"]>[] = [
  { value: "default", label: "Default" },
  { value: "off", label: "Off" },
  { value: "custom", label: "Custom" },
];

const UNIT_OPTIONS: SelectOption<BeforeUnit>[] = [
  { value: "minutes", label: "Minutes" },
  { value: "hours", label: "Hours" },
  { value: "days", label: "Days" },
];

const BEFORE_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: "15 min", minutes: 15 },
  { label: "1 hour", minutes: 60 },
  { label: "3 hours", minutes: 180 },
  { label: "1 day", minutes: 1440 },
  { label: "2 days", minutes: 2880 },
  { label: "1 week", minutes: 10080 },
];

type ComposerKind = "before" | "at";

export interface TaskReminderFieldProps {
  reminder: TaskReminder;
  onChange: (next: TaskReminder) => void;
  /** Current task kind's default reminder setting. */
  defaultSetting: TypeReminderSetting | undefined;
  /** Due value currently entered in the editor, or null when there is no date. */
  due: ISODateTime | null;
  now: Date;
  /** Optional id for the trigger button (label association). */
  id?: string;
}

/**
 * Per-task reminder row: a ghost mode select with a summary, plus a compact
 * inline composer for custom reminder items when mode is "custom".
 */
export function TaskReminderField({
  reminder,
  onChange,
  defaultSetting,
  due,
  now,
  id,
}: TaskReminderFieldProps) {
  const generatedId = useId();
  const triggerId = id ?? `${generatedId}-trigger`;

  const [composer, setComposer] = useState<ComposerKind | null>(null);
  const [customAmount, setCustomAmount] = useState<number | null>(null);
  const [customUnit, setCustomUnit] = useState<BeforeUnit>("hours");
  const [atDate, setAtDate] = useState("");
  const [atTime, setAtTime] = useState("");

  const summary = summarizeReminder(reminder, defaultSetting);
  const items = reminder.mode === "custom" ? reminder.items : [];
  const canAddMore = reminder.mode === "custom" && items.length < MAX_REMINDERS;
  // A "before due" composer makes no sense once the due date is cleared.
  const activeComposer: ComposerKind | null =
    !canAddMore || (composer === "before" && !due) ? null : composer;

  const customMinutes =
    customAmount === null ? null : minutesFromAmount(customAmount, customUnit);
  const atIso = atDate !== "" && atTime !== "" ? combineDateTime(atDate, atTime) : null;

  const setMode = (nextMode: TaskReminder["mode"]) => {
    if (nextMode === reminder.mode) return;
    if (nextMode === "default") {
      onChange({ mode: "default", items: [] });
    } else if (nextMode === "off") {
      onChange({ mode: "off", items: [] });
    } else {
      const prefill =
        reminder.mode === "default" ? defaultReminderItems(defaultSetting) : [];
      onChange({ mode: "custom", items: prefill });
    }
    setComposer(null);
  };

  const addItem = (item: TaskReminderItem): boolean => {
    if (reminder.mode !== "custom" || reminder.items.length >= MAX_REMINDERS) {
      return false;
    }
    const nextItems = addReminderItem(reminder.items, item);
    if (nextItems === reminder.items) return false;
    onChange({ mode: "custom", items: nextItems });
    return true;
  };

  const removeItem = (index: number) => {
    if (reminder.mode !== "custom") return;
    onChange({
      mode: "custom",
      items: reminder.items.filter((_, itemIndex) => itemIndex !== index),
    });
  };

  const openComposer = (kind: ComposerKind) => {
    if (kind === "at") {
      const defaults = defaultReminderAt(now);
      setAtDate(defaults.date);
      setAtTime(defaults.time);
    } else {
      setCustomAmount(null);
      setCustomUnit("hours");
    }
    setComposer(kind);
  };

  const composerItem: TaskReminderItem | null =
    activeComposer === "before"
      ? customMinutes === null
        ? null
        : { type: "before", minutes: customMinutes }
      : activeComposer === "at" && atIso !== null
        ? { type: "at", at: atIso }
        : null;
  const composerDuplicate = composerItem !== null && hasReminderItem(items, composerItem);
  const canAdd = composerItem !== null && !composerDuplicate;

  const handleAdd = () => {
    if (!composerItem || !canAdd) return;
    if (addItem(composerItem)) setComposer(null);
  };

  const addMenuItems: MenuItem[] = [
    ...BEFORE_PRESETS.map((preset) => ({
      label: `${preset.label} before due`,
      disabled:
        !due || hasReminderItem(items, { type: "before", minutes: preset.minutes }),
      onSelect: () => {
        addItem({ type: "before", minutes: preset.minutes });
      },
    })),
    {
      label: "Custom time before due…",
      icon: Timer,
      disabled: !due,
      separatorBefore: true,
      onSelect: () => openComposer("before"),
    },
    {
      label: "On a specific date…",
      icon: CalendarClock,
      onSelect: () => openComposer("at"),
    },
  ];

  return (
    <div className="flex flex-col">
      <div className="flex min-h-[44px] items-center gap-3 px-4 py-2">
        <div className="flex w-[7rem] shrink-0 items-center gap-2 text-[13px] text-text-muted">
          <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Reminder</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-end gap-0.5">
          <Select<TaskReminder["mode"]>
            id={triggerId}
            ariaLabel="Reminder mode"
            variant="ghost"
            className="h-11 max-w-full sm:h-9"
            searchable={false}
            value={reminder.mode}
            onChange={setMode}
            options={MODE_OPTIONS}
          />
          {reminder.mode === "default" && (
            <p className="max-w-full break-words pr-2 text-right text-xs leading-snug text-text-muted">
              {summary.replace(/^Default · /, "")}
            </p>
          )}
        </div>
      </div>

      {reminder.mode === "custom" && (
        <div className="flex flex-col gap-1 px-4 pb-3">
          {items.length > 0 ? (
            <ul className="flex flex-col" aria-label="Custom reminders">
              {items.map((item, index) => {
                const label = itemLabel(item);
                const passed = isReminderItemPast(item, due, now);
                const fires = fireTime(item, due);
                return (
                  <li
                    key={`${reminderItemKey(item)}-${index}`}
                    className="flex min-h-[44px] items-center gap-3 rounded-[10px] pl-3 pr-1 hover:bg-surface-2/60"
                  >
                    <Bell className="h-3.5 w-3.5 shrink-0 text-text-faint" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-text">{label}</p>
                      {(fires || passed) && (
                        <p className={clsx("truncate text-xs", passed ? "text-warning" : "text-text-muted")}>
                          {passed ? "Already passed" : fires}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      aria-label={`Remove reminder ${label}`}
                      className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-faint transition-colors ease-[var(--ease-out)] hover:bg-surface-2 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-8 sm:w-8"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-3 py-2 text-xs text-text-muted">
              No reminders yet. Add one below.
            </p>
          )}

          {activeComposer && (
            <div className="flex flex-col gap-3 rounded-[12px] bg-surface-2 ring-1 ring-hairline p-3">
              <p className="text-[13px] font-medium text-text">
                {activeComposer === "before" ? "Remind me before it's due" : "Remind me on"}
              </p>
              {activeComposer === "before" ? (
                <div className="flex items-center gap-2">
                  <div className="w-[8.5rem] shrink-0">
                    <NumberInput
                      value={customAmount}
                      onChange={setCustomAmount}
                      min={1}
                      max={999}
                      placeholder="2"
                      ariaLabel="Reminder amount"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Select<BeforeUnit>
                      ariaLabel="Reminder unit"
                      searchable={false}
                      value={customUnit}
                      onChange={setCustomUnit}
                      options={UNIT_OPTIONS}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="min-w-0 flex-1">
                    <DatePicker
                      value={atDate}
                      onChange={setAtDate}
                      ariaLabel="Reminder date"
                      clearable={false}
                    />
                  </div>
                  <div className="min-w-0 sm:w-[9rem] sm:shrink-0">
                    <TimePicker
                      value={atTime}
                      onChange={setAtTime}
                      ariaLabel="Reminder time"
                      step={15}
                    />
                  </div>
                </div>
              )}
              {composerDuplicate && (
                <p className="text-xs text-text-muted">That reminder is already set.</p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11 sm:h-9"
                  onClick={() => setComposer(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="h-11 sm:h-9"
                  disabled={!canAdd}
                  onClick={handleAdd}
                >
                  Add reminder
                </Button>
              </div>
            </div>
          )}

          {canAddMore && !activeComposer && (
            <div className="flex flex-col gap-1">
              <Menu
                align="start"
                ariaLabel="Add reminder"
                items={addMenuItems}
                triggerClassName="w-auto! gap-1.5 whitespace-nowrap rounded-[10px]! px-3 text-sm sm:h-9"
                trigger={
                  <>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add reminder
                  </>
                }
              />
              {!due && (
                <p className="px-3 text-xs text-text-muted">
                  Set a due date to add reminders before it&apos;s due.
                </p>
              )}
            </div>
          )}

          {items.length >= MAX_REMINDERS && (
            <p className="px-3 text-xs text-text-muted">You can set up to {MAX_REMINDERS} reminders.</p>
          )}
        </div>
      )}
    </div>
  );
}

function itemLabel(item: TaskReminderItem): string {
  if (item.type === "before") return `${formatBeforeMinutes(item.minutes)} due`;
  const date = new Date(item.at);
  return Number.isNaN(date.getTime()) ? item.at : format(date, "EEE d MMM, h:mm a");
}

/** When a "before due" reminder will actually fire, e.g. "Wed 25 Nov, 8:30 AM". */
function fireTime(item: TaskReminderItem, due: ISODateTime | null): string | null {
  if (item.type !== "before" || !due) return null;
  const dueMs = Date.parse(due);
  if (Number.isNaN(dueMs)) return null;
  return format(new Date(dueMs - item.minutes * 60_000), "EEE d MMM, h:mm a");
}

export default TaskReminderField;
