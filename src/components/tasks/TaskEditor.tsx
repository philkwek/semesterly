"use client";

import { useEffect, useId, useState } from "react";
import clsx from "clsx";
import {
  CalendarOff,
  Flag,
  Pencil,
  Plus,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Label,
  Select,
  Sheet,
  Tabs,
  Textarea,
} from "@/components/ui";
import type { TabOption } from "@/components/ui";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { KIND_META, PRIORITY_META } from "@/lib/colors";
import { combineDateTime, toISODate } from "@/lib/dates";
import { newId } from "@/lib/id";
import { parseRuleSourceRef } from "@/lib/recurrence";
import type {
  AutomationRule,
  ID,
  ISODate,
  ISODateTime,
  Priority,
  Subtask,
  Task,
  TaskKind,
  TaskReminder,
  TaskStatus,
} from "@/lib/types";
import { TaskDetails, TaskSourceNotices } from "./TaskDetails";
import { TaskReminderField } from "./TaskReminderField";
import { initialTaskReminder, prepareReminderForSave } from "./reminderFormat";
import { useTaskActions } from "./useTaskActions";

const TASK_KINDS = Object.keys(KIND_META) as TaskKind[];
const PRIORITIES: Priority[] = [1, 2, 3, 4];

const STATUS_OPTIONS: TabOption<TaskStatus>[] = [
  { value: "todo", label: "Not done" },
  { value: "doing", label: "In-progress" },
  { value: "done", label: "Done" },
];

const PILL_BASE =
  "pressable inline-flex h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ease-[var(--ease-out)] " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

const CHIP_BASE =
  "pressable inline-flex h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ease-[var(--ease-out)] " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-9";

const CHIP_ACTIVE = "border-transparent bg-ink text-ink-fg";
const CHIP_IDLE =
  "border-border bg-surface text-text-muted hover:bg-surface-2 hover:text-text";

function pillClass(active: boolean): string {
  return active ? CHIP_ACTIVE : CHIP_IDLE;
}

function chipClass(active: boolean): string {
  return active ? CHIP_ACTIVE : CHIP_IDLE;
}

function priorityChipClass(priority: Priority, selected: boolean): string {
  if (!selected) {
    return CHIP_IDLE;
  }
  if (priority === 1) {
    return "border-danger/30 bg-danger-soft text-danger";
  }
  if (priority === 2) {
    return "border-warning/30 bg-warning-soft text-warning";
  }
  return CHIP_ACTIVE;
}

function flagClass(priority: Priority): string {
  if (priority === 1) return "text-danger";
  if (priority === 2) return "text-warning";
  return "opacity-50";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Splits a stored due value into local date/time input values. */
function parseDueValue(due: string | null | undefined): { date: string; time: string } {
  if (!due) return { date: "", time: "" };
  if (/^\d{4}-\d{2}-\d{2}$/.test(due)) return { date: due, time: "23:59" };
  const parsed = new Date(due);
  if (Number.isNaN(parsed.getTime())) return { date: "", time: "" };
  return {
    date: toISODate(parsed),
    time: `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`,
  };
}

export interface TaskPrefill {
  title?: string;
  moduleId?: ID | null;
  kind?: TaskKind;
  priority?: Priority;
  due?: ISODateTime | null;
  allDay?: boolean;
  status?: TaskStatus;
  notes?: string;
  url?: string | null;
  gradeWeight?: number | null;
  focusDate?: ISODate | null;
  subtasks?: Subtask[];
  start?: ISODateTime | null;
}

export interface TaskEditorProps {
  open: boolean;
  onClose: () => void;
  /** Task being edited, or null to create a new one (optionally from `prefill`). */
  task: Task | null;
  prefill?: TaskPrefill;
}

/**
 * Sheet for editing every field of a task, or creating a new one when
 * `task` is null. Cmd/Ctrl+Enter saves.
 */
export function TaskEditor({ open, ...rest }: TaskEditorProps) {
  if (!open) return null;
  return <TaskEditorInner key={rest.task?.id ?? "new"} open={open} {...rest} />;
}

function TaskEditorInner({ open, onClose, task, prefill }: TaskEditorProps) {
  const { moduleById, rules, now } = useSemester();
  const { ready, tasks, updateTask } = useData();
  const { remove, setStatus } = useTaskActions();
  const today = toISODate(now);

  const liveTask = task ? tasks.find((item) => item.id === task.id) ?? null : null;
  const resolvedTask = task ? liveTask ?? task : null;
  const taskMissing = task !== null && ready && liveTask === null;

  const [mode, setMode] = useState<"view" | "edit">(() => (task ? "view" : "edit"));
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (taskMissing) onClose();
  }, [taskMissing, onClose]);

  if (taskMissing) return null;

  let automationRule: AutomationRule | null = null;
  if (resolvedTask?.source === "automation" && resolvedTask.sourceRef) {
    const ref = parseRuleSourceRef(resolvedTask.sourceRef);
    automationRule = ref ? rules.find((rule) => rule.id === ref.ruleId) ?? null : null;
  }

  const handleToggleSubtask = (subtaskId: ID, done: boolean) => {
    if (!resolvedTask) return;
    const subtasks = resolvedTask.subtasks.map((subtask) =>
      subtask.id === subtaskId ? { ...subtask, done } : subtask,
    );
    void updateTask(resolvedTask.id, { subtasks });
  };

  const handleDelete = async () => {
    if (!resolvedTask || deleting) return;
    setDeleting(true);
    try {
      await remove(resolvedTask);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  if (mode === "edit") {
    return (
      <TaskEditSheet
        key={resolvedTask?.id ?? "new"}
        open={open}
        onClose={onClose}
        task={resolvedTask}
        prefill={prefill}
        automationRule={automationRule}
        onCancel={() => {
          if (resolvedTask) setMode("view");
          else onClose();
        }}
      />
    );
  }

  const viewFooter = (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
      <div>
        {resolvedTask && (
          <Button
            variant="ghost"
            size="md"
            onClick={() => {
              void handleDelete();
            }}
            disabled={deleting}
            leftIcon={<Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />}
          >
            <span className="text-danger">Delete</span>
          </Button>
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        <Button variant="secondary" size="md" onClick={onClose} disabled={deleting}>
          Close
        </Button>
        <Button
          size="md"
          onClick={() => setMode("edit")}
          disabled={deleting}
          leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}
        >
          Edit
        </Button>
      </div>
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title="Task" className="sm:max-w-xl" footer={viewFooter}>
      {resolvedTask && (
        <TaskDetails
          task={resolvedTask}
          module={moduleById(resolvedTask.moduleId)}
          automationRule={automationRule}
          now={now}
          today={today}
          onToggleSubtask={handleToggleSubtask}
          onSetStatus={(next) => {
            void setStatus(resolvedTask, next);
          }}
          onAddNotes={() => setMode("edit")}
        />
      )}
    </Sheet>
  );
}

interface TaskEditSheetProps {
  open: boolean;
  onClose: () => void;
  task: Task | null;
  prefill?: TaskPrefill;
  automationRule: AutomationRule | null;
  onCancel: () => void;
}

function TaskEditSheet({
  open,
  onClose,
  task,
  prefill,
  automationRule,
  onCancel,
}: TaskEditSheetProps) {
  const { modules, moduleById, semester, now } = useSemester();
  const { addTask, updateTask, settings } = useData();
  const { remove } = useTaskActions();

  const idPrefix = useId();
  const formId = `${idPrefix}-form`;
  const today = toISODate(now);

  const initialDue = parseDueValue(task ? task.due : prefill?.due ?? null);
  const initialModuleId: ID | null = task ? task.moduleId : prefill?.moduleId ?? null;
  const initialFocus = (task ? task.focusDate : prefill?.focusDate) ?? null;

  const [title, setTitle] = useState(task?.title ?? prefill?.title ?? "");
  const [showTitleError, setShowTitleError] = useState(false);
  const [moduleId, setModuleId] = useState<ID | null>(() =>
    initialModuleId && moduleById(initialModuleId) ? initialModuleId : null,
  );
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? prefill?.kind ?? "todo");
  const [priority, setPriority] = useState<Priority>(task?.priority ?? prefill?.priority ?? 3);
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? prefill?.status ?? "todo");
  const [dueDate, setDueDate] = useState(initialDue.date);
  const [dueTime, setDueTime] = useState(initialDue.time);
  const [allDay, setAllDay] = useState<boolean>(() => {
    if (initialDue.date === "") return false;
    if (task) return task.allDay;
    if (prefill?.allDay !== undefined) return prefill.allDay;
    if (prefill?.due && /^\d{4}-\d{2}-\d{2}$/.test(prefill.due)) return true;
    return false;
  });
  const [gradeWeight, setGradeWeight] = useState(
    task?.gradeWeight != null
      ? String(task.gradeWeight)
      : prefill?.gradeWeight != null
        ? String(prefill.gradeWeight)
        : "",
  );
  const [url, setUrl] = useState(task?.url ?? prefill?.url ?? "");
  const [notes, setNotes] = useState(task?.notes ?? prefill?.notes ?? "");
  const [subtasks, setSubtasks] = useState<Subtask[]>(() =>
    (task?.subtasks ?? prefill?.subtasks ?? []).map((subtask) => ({ ...subtask })),
  );
  const [subtaskInput, setSubtaskInput] = useState("");
  const [focusToday, setFocusToday] = useState(initialFocus === today);
  const [reminder, setReminder] = useState<TaskReminder>(() =>
    initialTaskReminder(task?.reminder),
  );
  const [saving, setSaving] = useState(false);

  const activeModule = moduleId ? moduleById(moduleId) : null;
  const moduleOptions =
    activeModule && !modules.some((mod) => mod.id === activeModule.id)
      ? [...modules, activeModule]
      : modules;

  const titleInvalid = showTitleError && title.trim() === "";
  const canSave = title.trim() !== "" && Boolean(semester) && !saving;
  const reminderDue =
    dueDate === ""
      ? null
      : combineDateTime(dueDate, allDay || dueTime === "" ? "23:59" : dueTime);

  const addSubtask = () => {
    const text = subtaskInput.trim();
    if (text === "") return;
    setSubtasks((prev) => [...prev, { id: newId(), title: text, done: false }]);
    setSubtaskInput("");
  };

  const toggleSubtask = (id: ID, done: boolean) => {
    setSubtasks((prev) => prev.map((subtask) => (subtask.id === id ? { ...subtask, done } : subtask)));
  };

  const removeSubtask = (id: ID) => {
    setSubtasks((prev) => prev.filter((subtask) => subtask.id !== id));
  };

  const handleSave = async () => {
    if (saving) return;
    const trimmedTitle = title.trim();
    if (trimmedTitle === "") {
      setShowTitleError(true);
      return;
    }

    const weightNumber = gradeWeight.trim() === "" ? null : Number(gradeWeight);
    const weight =
      weightNumber !== null && Number.isFinite(weightNumber)
        ? Math.min(100, Math.max(0, weightNumber))
        : null;

    const noDate = dueDate === "";
    const effectiveAllDay = noDate ? false : allDay || dueTime === "";
    const due = noDate ? null : combineDateTime(dueDate, effectiveAllDay ? "23:59" : dueTime);
    const cleanUrl = url.trim() === "" ? null : url.trim();
    const cleanSubtasks = subtasks
      .map((subtask) => ({ ...subtask, title: subtask.title.trim() }))
      .filter((subtask) => subtask.title.length > 0);
    const focusDate = focusToday ? today : null;
    const savedReminder = prepareReminderForSave(reminder);

    setSaving(true);
    try {
      if (task) {
        await updateTask(task.id, {
          title: trimmedTitle,
          moduleId,
          kind,
          status,
          priority,
          due,
          allDay: effectiveAllDay,
          gradeWeight: weight,
          focusDate,
          reminder: savedReminder,
          subtasks: cleanSubtasks,
          url: cleanUrl,
          notes,
        });
      } else {
        if (!semester) return;
        await addTask({
          semesterId: semester.id,
          moduleId,
          title: trimmedTitle,
          notes,
          kind,
          status,
          priority,
          due,
          allDay: effectiveAllDay,
          start: prefill?.start ?? null,
          gradeWeight: weight,
          focusDate,
          reminder: savedReminder,
          subtasks: cleanSubtasks,
          url: cleanUrl,
          source: "manual",
          sourceRef: null,
          completedAt: status === "done" ? new Date().toISOString() : null,
        });
      }
      // Existing task: back to the reading view. New task: close the sheet.
      onCancel();
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSave();
  };

  const handleFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      void handleSave();
    }
  };

  const handleDelete = async () => {
    if (!task || saving) return;
    setSaving(true);
    try {
      await remove(task);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
      <div>
        {task && (
          <Button
            variant="ghost"
            size="md"
            onClick={() => {
              void handleDelete();
            }}
            disabled={saving}
            leftIcon={<Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />}
          >
            <span className="text-danger">Delete</span>
          </Button>
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        <Button variant="secondary" size="md" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" form={formId} size="md" loading={saving} disabled={!canSave}>
          Save
        </Button>
      </div>
    </div>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={task ? "Edit task" : "New task"}
      className="sm:max-w-xl"
      footer={footer}
    >
      <form
        id={formId}
        onSubmit={handleSubmit}
        onKeyDown={handleFormKeyDown}
        className="flex flex-col gap-5 pb-1"
      >
        <div className="flex flex-col gap-1.5">
          <Input
            aria-label="Title"
            placeholder="What needs to be done?"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (showTitleError) setShowTitleError(false);
            }}
            invalid={titleInvalid}
            className="h-12 text-base font-medium"
          />
          {titleInvalid && (
            <p role="alert" className="text-xs text-danger">
              Title is required.
            </p>
          )}
        </div>

        {task && <TaskSourceNotices task={task} automationRule={automationRule} />}

        <div className="surface-card flex flex-col gap-4 p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <Field label="Module" htmlFor={`${idPrefix}-module`}>
              <Select
                id={`${idPrefix}-module`}
                value={moduleId ?? ""}
                onChange={(event) => setModuleId(event.target.value || null)}
              >
                <option value="">No module</option>
                {moduleOptions.map((mod) => (
                  <option key={mod.id} value={mod.id}>
                    {mod.code} — {mod.name}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${idPrefix}-date`} optional>
                Due
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id={`${idPrefix}-date`}
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                  className="min-w-0 flex-1"
                  aria-label="Due date"
                />
                <div className="w-28 shrink-0 sm:w-[7.5rem]">
                  <Input
                    type="time"
                    value={dueTime}
                    onChange={(event) => setDueTime(event.target.value)}
                    disabled={dueDate === "" || allDay}
                    aria-label="Due time"
                  />
                </div>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={dueDate === ""}
                  onClick={() => {
                    setDueDate("");
                    setAllDay(false);
                  }}
                  className={clsx(PILL_BASE, pillClass(dueDate === ""))}
                >
                  <CalendarOff className="h-3.5 w-3.5" aria-hidden="true" />
                  No date
                </button>
                <button
                  type="button"
                  aria-pressed={allDay}
                  disabled={dueDate === ""}
                  onClick={() => setAllDay((value) => !value)}
                  className={clsx(PILL_BASE, pillClass(allDay))}
                >
                  All day
                </button>
              </div>
            </div>
          </div>

          <TaskReminderField
            id={`${idPrefix}-reminder`}
            reminder={reminder}
            onChange={setReminder}
            defaultSetting={settings.reminders[kind]}
            due={reminderDue}
            now={now}
          />

          <div className="flex flex-col gap-2">
            <span className="label-mono">Type</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Task type">
              {TASK_KINDS.map((taskKind) => {
                const meta = KIND_META[taskKind];
                const Icon = meta.icon;
                const selected = kind === taskKind;
                return (
                  <button
                    key={taskKind}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setKind(taskKind)}
                    className={clsx(CHIP_BASE, chipClass(selected))}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="label-mono">Priority</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Priority">
              {PRIORITIES.map((p) => {
                const selected = priority === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPriority(p)}
                    className={clsx(CHIP_BASE, "px-3", priorityChipClass(p, selected))}
                  >
                    <Flag
                      className={clsx("h-3.5 w-3.5 shrink-0", flagClass(p))}
                      fill="currentColor"
                      aria-hidden="true"
                    />
                    {PRIORITY_META[p].label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div className="flex flex-col gap-2">
            <span className="label-mono">Status</span>
            <Tabs<TaskStatus>
              className="[&_button]:h-11 sm:[&_button]:h-9"
              options={STATUS_OPTIONS}
              value={status}
              onChange={setStatus}
              ariaLabel="Status"
            />
          </div>
          <button
            type="button"
            aria-pressed={focusToday}
            onClick={() => setFocusToday((value) => !value)}
            className={clsx(
              "pressable inline-flex h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ease-[var(--ease-out)] sm:h-9",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              pillClass(focusToday),
            )}
          >
            <Sun className={clsx("h-4 w-4", focusToday && "fill-current")} aria-hidden="true" />
            Focus today
          </button>
        </div>

        <div className="surface-card grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5">
          <Field label="Grade weight" htmlFor={`${idPrefix}-weight`} optional hint="% of final grade">
            <div className="relative">
              <Input
                id={`${idPrefix}-weight`}
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="any"
                placeholder="e.g. 15"
                value={gradeWeight}
                onChange={(event) => setGradeWeight(event.target.value)}
                className="pr-8"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-text-faint">
                %
              </span>
            </div>
          </Field>

          <Field label="Link" htmlFor={`${idPrefix}-url`} optional>
            <Input
              id={`${idPrefix}-url`}
              type="url"
              inputMode="url"
              placeholder="https://…"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
          </Field>
        </div>

        <div className="surface-card">
          <div className="px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
            <span className="label-mono">Subtasks</span>
          </div>
          {subtasks.length > 0 && (
            <ul className="divide-hairline border-t-[0.5px] border-hairline">
              {subtasks.map((subtask) => (
                <li
                  key={subtask.id}
                  className="flex min-h-[44px] items-center gap-2 px-4 py-1 sm:px-5"
                >
                  <Checkbox
                    size="sm"
                    checked={subtask.done}
                    onChange={(checked) => toggleSubtask(subtask.id, checked)}
                    ariaLabel={
                      subtask.done
                        ? `Mark "${subtask.title}" as not done`
                        : `Mark "${subtask.title}" as done`
                    }
                  />
                  <span
                    className={clsx(
                      "min-w-0 flex-1 break-words text-[15px]",
                      subtask.done ? "text-text-faint line-through" : "text-text",
                    )}
                  >
                    {subtask.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeSubtask(subtask.id)}
                    aria-label={`Remove subtask ${subtask.title}`}
                    className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-faint transition-colors ease-[var(--ease-out)] hover:bg-surface-2 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div
            className="flex items-center gap-2 border-t-[0.5px] border-hairline px-4 py-3 sm:px-5"
          >
            <Input
              className="min-w-0 flex-1"
              value={subtaskInput}
              onChange={(event) => setSubtaskInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.stopPropagation();
                  addSubtask();
                }
              }}
              placeholder="Add a subtask…"
              aria-label="New subtask"
            />
            <Button
              variant="secondary"
              size="md"
              onClick={addSubtask}
              disabled={subtaskInput.trim() === ""}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              Add
            </Button>
          </div>
        </div>

        <Field label="Notes" htmlFor={`${idPrefix}-notes`} optional>
          <Textarea
            id={`${idPrefix}-notes`}
            rows={4}
            placeholder="Notes, links, reminders…"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </form>
    </Sheet>
  );
}

export default TaskEditor;
