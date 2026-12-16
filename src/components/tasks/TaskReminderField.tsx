"use client";

import { useId, useState } from "react";
import clsx from "clsx";
import { BellRing, ChevronDown, Plus, X } from "lucide-react";
import { Button, Collapse, Field, Input, Select } from "@/components/ui";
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
  formatReminderItem,
  hasReminderItem,
  isReminderItemPast,
  minutesFromAmount,
  reminderItemKey,
  summarizeReminder,
  type BeforeUnit,
} from "./reminderFormat";

const PILL_BASE =
  "pressable inline-flex h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ease-[var(--ease-out)] " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

const CHIP_ACTIVE = "border-transparent bg-ink text-ink-fg";
const CHIP_IDLE =
  "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text";

function pillClass(active: boolean): string {
  return active ? CHIP_ACTIVE : CHIP_IDLE;
}

const MODE_OPTIONS: Array<{ value: TaskReminder["mode"]; label: string }> = [
  { value: "default", label: "Default" },
  { value: "off", label: "Off" },
  { value: "custom", label: "Custom" },
];

const BEFORE_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: "15 min", minutes: 15 },
  { label: "1 hour", minutes: 60 },
  { label: "3 hours", minutes: 180 },
  { label: "1 day", minutes: 1440 },
  { label: "2 days", minutes: 2880 },
  { label: "1 week", minutes: 10080 },
];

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
 * Per-task reminder control: a summary button that expands an inline panel
 * with Default / Off / Custom modes and custom reminder editing.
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
  const panelId = `${generatedId}-panel`;
  const hintId = `${generatedId}-before-hint`;

  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addType, setAddType] = useState<"before" | "at">("before");
  const [customAmount, setCustomAmount] = useState("");
  const [customUnit, setCustomUnit] = useState<BeforeUnit>("minutes");
  const [atDate, setAtDate] = useState("");
  const [atTime, setAtTime] = useState("");

  const summary = summarizeReminder(reminder, defaultSetting);
  const items = reminder.mode === "custom" ? reminder.items : [];
  const canAddMore = reminder.mode === "custom" && items.length < MAX_REMINDERS;
  const composerOpen = adding && canAddMore;
  const effectiveAddType: "before" | "at" = due ? addType : "at";

  const parsedAmount = customAmount.trim() === "" ? null : Number(customAmount);
  const customMinutes =
    parsedAmount === null ? null : minutesFromAmount(parsedAmount, customUnit);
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
    setAdding(false);
  };

  const addItem = (item: TaskReminderItem): boolean => {
    if (reminder.mode !== "custom" || reminder.items.length >= MAX_REMINDERS) {
      return false;
    }
    const nextItems = addReminderItem(reminder.items, item);
    if (nextItems === reminder.items) return false;
    onChange({ mode: "custom", items: nextItems });
    if (nextItems.length >= MAX_REMINDERS) setAdding(false);
    return true;
  };

  const removeItem = (index: number) => {
    if (reminder.mode !== "custom") return;
    onChange({
      mode: "custom",
      items: reminder.items.filter((_, itemIndex) => itemIndex !== index),
    });
  };

  const openComposer = () => {
    const defaults = defaultReminderAt(now);
    setAtDate(defaults.date);
    setAtTime(defaults.time);
    setAddType(due ? "before" : "at");
    setAdding(true);
  };

  const handleAddCustom = () => {
    if (customMinutes === null) return;
    if (addItem({ type: "before", minutes: customMinutes })) {
      setCustomAmount("");
    }
  };

  const handleAddAt = () => {
    if (atIso === null) return;
    addItem({ type: "at", at: atIso });
  };

  const handleComposerEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (effectiveAddType === "before") handleAddCustom();
    else handleAddAt();
  };

  return (
    <Field label="Reminder" htmlFor={triggerId} className="min-w-0">
      <button
        id={triggerId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={clsx(
          "pressable flex min-h-11 w-full items-center justify-between gap-2 rounded-[11px] border border-border bg-surface px-3.5 py-2 text-left text-base text-text transition-[border-color,box-shadow] duration-150 sm:text-sm",
          "hover:border-border-strong focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15",
          open && "border-border-strong",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <BellRing className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
          <span className="min-w-0 break-words">{summary}</span>
        </span>
        <ChevronDown
          className={clsx(
            "h-4 w-4 shrink-0 text-text-muted transition-transform duration-150 ease-[var(--ease-out)]",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      <Collapse open={open}>
        <div className="pt-2">
          <div
            id={panelId}
            role="group"
            aria-label="Reminder settings"
            className="flex flex-col gap-3 rounded-xl border border-hairline bg-bg-subtle p-3"
          >
            <div
              className="grid grid-cols-3 gap-1.5"
              role="group"
              aria-label="Reminder mode"
            >
              {MODE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={reminder.mode === option.value}
                  onClick={() => setMode(option.value)}
                  className={clsx(
                    PILL_BASE,
                    "w-full justify-center",
                    pillClass(reminder.mode === option.value),
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {reminder.mode === "custom" && (
              <div className="flex flex-col gap-2">
                {items.length > 0 && (
                  <ul className="flex flex-col gap-1.5" aria-label="Custom reminders">
                    {items.map((item, index) => {
                      const label = formatReminderItem(item);
                      const passed = isReminderItemPast(item, due, now);
                      return (
                        <li
                          key={`${reminderItemKey(item)}-${index}`}
                          className="flex min-h-[44px] items-center gap-2 rounded-[10px] border border-hairline bg-surface px-3 py-1.5"
                        >
                          <span className="min-w-0 flex-1 break-words text-sm text-text">
                            {label}
                          </span>
                          {passed && (
                            <span className="shrink-0 whitespace-nowrap text-xs text-text-muted">
                              Already passed
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => removeItem(index)}
                            aria-label={`Remove reminder ${label}`}
                            className="pressable -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-faint transition-colors ease-[var(--ease-out)] hover:bg-surface-2 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {canAddMore && !adding && (
                  <Button
                    variant="secondary"
                    size="md"
                    className="self-start"
                    leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    onClick={openComposer}
                  >
                    Add reminder
                  </Button>
                )}

                {items.length >= MAX_REMINDERS && (
                  <p className="text-xs text-text-muted">Up to {MAX_REMINDERS} reminders.</p>
                )}

                {composerOpen && (
                  <div className="flex flex-col gap-3 rounded-[10px] border border-hairline bg-surface p-3">
                    <div
                      className="flex flex-wrap gap-1.5"
                      role="group"
                      aria-label="Reminder timing"
                    >
                      <button
                        type="button"
                        aria-pressed={effectiveAddType === "before"}
                        aria-describedby={!due ? hintId : undefined}
                        disabled={!due}
                        onClick={() => setAddType("before")}
                        className={clsx(
                          PILL_BASE,
                          pillClass(effectiveAddType === "before"),
                        )}
                      >
                        Before due
                      </button>
                      <button
                        type="button"
                        aria-pressed={effectiveAddType === "at"}
                        onClick={() => setAddType("at")}
                        className={clsx(PILL_BASE, pillClass(effectiveAddType === "at"))}
                      >
                        At a date and time
                      </button>
                    </div>

                    {!due && (
                      <p id={hintId} className="text-xs text-text-muted">
                        Set a due date to add a before-due reminder.
                      </p>
                    )}

                    {effectiveAddType === "before" ? (
                      <div className="flex flex-col gap-2.5">
                        <div
                          className="flex flex-wrap gap-1.5"
                          role="group"
                          aria-label="Before due presets"
                        >
                          {BEFORE_PRESETS.map((preset) => {
                            const candidate: TaskReminderItem = {
                              type: "before",
                              minutes: preset.minutes,
                            };
                            const exists = hasReminderItem(items, candidate);
                            return (
                              <button
                                key={preset.minutes}
                                type="button"
                                disabled={exists}
                                onClick={() => addItem(candidate)}
                                className={clsx(PILL_BASE, pillClass(false))}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            aria-label="Custom reminder amount"
                            placeholder="Amount"
                            value={customAmount}
                            onChange={(event) => setCustomAmount(event.target.value)}
                            onKeyDown={handleComposerEnter}
                            className="min-w-0 flex-1"
                          />
                          <Select
                            aria-label="Custom reminder unit"
                            value={customUnit}
                            onChange={(event) =>
                              setCustomUnit(event.target.value as BeforeUnit)
                            }
                            wrapperClassName="w-28 shrink-0"
                          >
                            <option value="minutes">Minutes</option>
                            <option value="hours">Hours</option>
                            <option value="days">Days</option>
                          </Select>
                          <Button
                            variant="secondary"
                            size="md"
                            className="px-4"
                            disabled={
                              customMinutes === null ||
                              hasReminderItem(items, {
                                type: "before",
                                minutes: customMinutes,
                              })
                            }
                            onClick={handleAddCustom}
                          >
                            Add
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        <div className="flex items-center gap-2">
                          <Input
                            type="date"
                            aria-label="Reminder date"
                            value={atDate}
                            onChange={(event) => setAtDate(event.target.value)}
                            onKeyDown={handleComposerEnter}
                            className="min-w-0 flex-1"
                          />
                          <div className="w-28 shrink-0">
                            <Input
                              type="time"
                              aria-label="Reminder time"
                              value={atTime}
                              onChange={(event) => setAtTime(event.target.value)}
                              onKeyDown={handleComposerEnter}
                            />
                          </div>
                        </div>
                        <div>
                          <Button
                            variant="secondary"
                            size="md"
                            className="px-4"
                            disabled={
                              atIso === null ||
                              hasReminderItem(items, { type: "at", at: atIso })
                            }
                            onClick={handleAddAt}
                          >
                            Add
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </Collapse>
    </Field>
  );
}

export default TaskReminderField;
