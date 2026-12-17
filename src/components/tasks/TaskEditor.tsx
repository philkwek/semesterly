"use client";

import { useEffect, useId, useState } from "react";
import clsx from "clsx";
import {
  BookOpen,
  CalendarDays,
  CircleDot,
  Flag,
  Pencil,
  Plus,
  Sun,
  Tag,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Button,
  Checkbox,
  DatePicker,
  Field,
  Input,
  Select,
  Sheet,
  Switch,
  Textarea,
  TimePicker,
  useToast,
} from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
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
import { BreakdownSheet } from "./BreakdownSheet";
import { TaskDetails, TaskSourceNotices } from "./TaskDetails";
import { TaskReminderField } from "./TaskReminderField";
import { initialTaskReminder, prepareReminderForSave } from "./reminderFormat";
import { useTaskActions } from "./useTaskActions";

const TASK_KINDS = Object.keys(KIND_META) as TaskKind[];
const BREAKDOWN_KINDS: TaskKind[] = ["assignment", "exam", "lab", "quiz"];
const PRIORITIES: Priority[] = [1, 2, 3, 4];

/** AI breakdown is offered for doable kinds with a future due date. */
function canBreakDownTask(task: Task, now: Date): boolean {
  if (!BREAKDOWN_KINDS.includes(task.kind)) return false;
  if (task.status === "done") return false;
  if (!task.due) return false;
  const dueMs = new Date(task.due).getTime();
  return Number.isFinite(dueMs) && dueMs > now.getTime();
}

const STATUS_OPTIONS: SelectOption<TaskStatus>[] = [
  { value: "todo", label: "Not done" },
  { value: "doing", label: "In progress" },
  { value: "done", label: "Done" },
];

const KIND_OPTIONS: SelectOption<TaskKind>[] = TASK_KINDS.map((taskKind) => {
  const meta = KIND_META[taskKind];
  const Icon = meta.icon;
  return {
    value: taskKind,
    label: meta.label,
    icon: <Icon className="h-3.5 w-3.5" aria-hidden="true" />,
  };
});

type PriorityValue = "1" | "2" | "3" | "4";

function flagClass(priority: Priority): string {
  if (priority === 1) return "text-danger";
  if (priority === 2) return "text-warning";
  return "opacity-50";
}

const PRIORITY_OPTIONS: SelectOption<PriorityValue>[] = PRIORITIES.map((priority) => ({
  value: String(priority) as PriorityValue,
  label: PRIORITY_META[priority].label,
  icon: (
    <Flag
      className={clsx("h-3.5 w-3.5", flagClass(priority))}
      fill="currentColor"
      aria-hidden="true"
    />
  ),
}));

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

const GHOST_CONTROL_CLASS = "h-11 min-w-0 max-w-full sm:h-9";

interface PropertyRowProps {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}

function PropertyRow({ icon: Icon, label, children }: PropertyRowProps) {
  return (
    <div className="flex min-h-[44px] items-center gap-3 px-4 py-2">
      <div className="flex w-[7rem] shrink-0 items-center gap-2 text-[13px] text-text-muted">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5">
        {children}
      </div>
    </div>
  );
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
  const ai = useAiAvailable();
  const { toast } = useToast();
  const today = toISODate(now);

  const liveTask = task ? tasks.find((item) => item.id === task.id) ?? null : null;
  const resolvedTask = task ? liveTask ?? task : null;
  const taskMissing = task !== null && ready && liveTask === null;

  const [mode, setMode] = useState<"view" | "edit">(() => (task ? "view" : "edit"));
  const [deleting, setDeleting] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);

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

  const canBreakDown =
    ai.enabled && resolvedTask !== null && canBreakDownTask(resolvedTask, now);

  const handleAcceptBreakdown = (subtasks: Subtask[]) => {
    if (!resolvedTask) return;
    void updateTask(resolvedTask.id, { subtasks: [...resolvedTask.subtasks, ...subtasks] });
    toast({ title: `Added ${subtasks.length} step${subtasks.length === 1 ? "" : "s"}` });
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
    <>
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
            onBreakDown={canBreakDown ? () => setBreakdownOpen(true) : undefined}
          />
        )}
      </Sheet>
      {resolvedTask && canBreakDown && (
        <BreakdownSheet
          open={breakdownOpen}
          task={resolvedTask}
          onClose={() => setBreakdownOpen(false)}
          onAccept={handleAcceptBreakdown}
        />
      )}
    </>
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
  const initialAllDay = (() => {
    if (initialDue.date === "") return false;
    if (task) return task.allDay;
    if (prefill?.allDay !== undefined) return prefill.allDay;
    if (prefill?.due && /^\d{4}-\d{2}-\d{2}$/.test(prefill.due)) return true;
    return false;
  })();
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
  const [dueTime, setDueTime] = useState(initialAllDay ? "" : initialDue.time);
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

  const moduleSelectOptions: SelectOption<string>[] = [
    { value: "", label: "No module" },
    ...moduleOptions.map((mod) => ({
      value: mod.id,
      label: `${mod.code} — ${mod.name}`,
    })),
  ];

  const titleInvalid = showTitleError && title.trim() === "";
  const canSave = title.trim() !== "" && Boolean(semester) && !saving;
  const reminderDue =
    dueDate === ""
      ? null
      : combineDateTime(dueDate, dueTime === "" ? "23:59" : dueTime);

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

    const noDate = dueDate === "";
    const effectiveAllDay = noDate ? false : dueTime === "";
    const due = noDate ? null : combineDateTime(dueDate, effectiveAllDay ? "23:59" : dueTime);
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
          focusDate,
          reminder: savedReminder,
          subtasks: cleanSubtasks,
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
          focusDate,
          reminder: savedReminder,
          subtasks: cleanSubtasks,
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

        <div className="surface-card divide-hairline">
          <PropertyRow icon={BookOpen} label="Module">
            <Select<string>
              id={`${idPrefix}-module`}
              ariaLabel="Module"
              variant="ghost"
              searchable
              className={GHOST_CONTROL_CLASS}
              value={moduleId ?? ""}
              onChange={(value) => setModuleId(value || null)}
              options={moduleSelectOptions}
            />
          </PropertyRow>

          <PropertyRow icon={CalendarDays} label="Due">
            <DatePicker
              ariaLabel="Due date"
              variant="ghost"
              clearable
              placeholder="No date"
              className={GHOST_CONTROL_CLASS}
              value={dueDate}
              onChange={(value) => {
                setDueDate(value);
                if (value === "") setDueTime("");
              }}
            />
            {dueDate !== "" && (
              <TimePicker
                ariaLabel="Due time"
                variant="ghost"
                emptyLabel="All day"
                step={30}
                className={GHOST_CONTROL_CLASS}
                value={dueTime}
                onChange={setDueTime}
              />
            )}
          </PropertyRow>

          <PropertyRow icon={Tag} label="Type">
            <Select<TaskKind>
              ariaLabel="Task type"
              variant="ghost"
              searchable
              className={GHOST_CONTROL_CLASS}
              value={kind}
              onChange={setKind}
              options={KIND_OPTIONS}
            />
          </PropertyRow>

          <PropertyRow icon={Flag} label="Priority">
            <Select<PriorityValue>
              ariaLabel="Priority"
              variant="ghost"
              searchable={false}
              className={GHOST_CONTROL_CLASS}
              value={String(priority) as PriorityValue}
              onChange={(value) => setPriority(Number(value) as Priority)}
              options={PRIORITY_OPTIONS}
            />
          </PropertyRow>

          <PropertyRow icon={CircleDot} label="Status">
            <Select<TaskStatus>
              ariaLabel="Status"
              variant="ghost"
              searchable={false}
              className={GHOST_CONTROL_CLASS}
              value={status}
              onChange={setStatus}
              options={STATUS_OPTIONS}
            />
          </PropertyRow>

          <PropertyRow icon={Sun} label="Focus today">
            <Switch
              ariaLabel="Focus today"
              checked={focusToday}
              onChange={setFocusToday}
            />
          </PropertyRow>

          <TaskReminderField
            id={`${idPrefix}-reminder`}
            reminder={reminder}
            onChange={setReminder}
            defaultSetting={settings.reminders[kind]}
            due={reminderDue}
            now={now}
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="label-mono">Subtasks</span>
          {subtasks.length > 0 && (
            <ul className="divide-hairline">
              {subtasks.map((subtask) => (
                <li key={subtask.id} className="flex min-h-[44px] items-center gap-2 py-1">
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
          <div className="flex items-center gap-2">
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
              variant="ghost"
              size="icon"
              className="shrink-0"
              onClick={addSubtask}
              disabled={subtaskInput.trim() === ""}
              aria-label="Add subtask"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            />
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
