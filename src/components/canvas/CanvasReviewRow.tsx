"use client";

import { useState } from "react";
import clsx from "clsx";
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  Flag,
  Plus,
  Tag,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  Collapse,
  DatePicker,
  Input,
  ModuleBadge,
  Select,
  TimePicker,
} from "@/components/ui";
import type { SelectOption } from "@/components/ui";
import { KIND_META, PRIORITY_META } from "@/lib/colors";
import { notesFromCanvas } from "@/lib/canvasPending";
import { combineDateTime, formatDue, formatShortDate, formatShortDateWithDay } from "@/lib/dates";
import type {
  CanvasPendingItem,
  ID,
  Module,
  Priority,
  Task,
  TaskKind,
} from "@/lib/types";
import type { ReviewEntry } from "./canvasReview";

const TASK_KINDS = Object.keys(KIND_META) as TaskKind[];
const PRIORITIES: Priority[] = [1, 2, 3, 4];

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
  const date = `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`;
  return {
    date,
    time: `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`,
  };
}

/** Short due label used in rows. Finished work gets a plain date, so it never reads as overdue. */
function formatDueLabel(
  due: string | null,
  allDay: boolean,
  now: Date,
  finished: boolean,
): string {
  if (!due) return "No date";
  const parsed = new Date(due);
  if (Number.isNaN(parsed.getTime())) return due;
  if (finished) return formatShortDateWithDay(parsed);
  if (allDay) return `${formatShortDate(parsed)} · All day`;
  return formatDue(due, now);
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

export type CanvasPendingPatch = Partial<
  Pick<CanvasPendingItem, "title" | "moduleId" | "kind" | "priority" | "due" | "allDay">
>;

type TitleSaveRef = { current: Promise<void> | null };

function TitleInput({
  initialTitle,
  disabled,
  onSave,
  saveRef,
}: {
  initialTitle: string;
  disabled: boolean;
  onSave: (title: string) => Promise<void>;
  saveRef: TitleSaveRef;
}) {
  const [title, setTitle] = useState(initialTitle);

  const commit = (): Promise<void> => {
    const trimmed = title.trim();
    if (trimmed === "") {
      setTitle(initialTitle);
      return Promise.resolve();
    }
    if (trimmed === initialTitle) {
      setTitle(trimmed);
      return Promise.resolve();
    }
    const promise = onSave(trimmed).catch(() => undefined);
    saveRef.current = promise;
    void promise.finally(() => {
      if (saveRef.current === promise) saveRef.current = null;
    });
    return promise;
  };

  return (
    <Input
      aria-label="Title"
      value={title}
      disabled={disabled}
      onChange={(event) => setTitle(event.target.value)}
      onBlur={() => {
        void commit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          void commit();
        }
      }}
      className="h-11 font-medium"
    />
  );
}

function RowTitleToggle({
  title,
  meta,
  expanded,
  disabled,
  onToggle,
  className,
}: {
  title: string;
  meta: React.ReactNode;
  expanded: boolean;
  disabled: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      disabled={disabled}
      onClick={onToggle}
      className={clsx(
        "flex min-w-0 items-start gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="break-words text-[15px] font-medium leading-snug text-text">
          {title}
        </span>
        {meta}
      </span>
      <ChevronDown
        className={clsx(
          "mt-1 h-3.5 w-3.5 shrink-0 text-text-faint transition-transform duration-150",
          expanded && "rotate-180",
        )}
        aria-hidden="true"
      />
    </button>
  );
}

/** One side of the duplicate comparison. Only the new Canvas item gets the green edge. */
function CompareSide({
  label,
  isNew = false,
  title,
  module,
  kind,
  due,
  badge,
  action,
}: {
  label: string;
  isNew?: boolean;
  title: React.ReactNode;
  module: Module | null;
  kind: TaskKind;
  due: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div
      className={clsx(
        "flex min-w-0 flex-col items-start gap-1.5 rounded-xl border bg-surface-2 p-3",
        isNew ? "border-success" : "border-border-strong",
      )}
    >
      <div className="flex w-full items-start justify-between gap-2 text-xs font-medium">
        <p className={isNew ? "text-success" : "text-text-muted"}>{label}</p>
        {action}
      </div>
      <div className="w-full min-w-0 break-words text-[15px] font-medium leading-snug text-text">
        {title}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1 text-xs leading-relaxed text-text-muted">
        {module ? <ModuleBadge module={module} /> : <span>No module</span>}
        <span>{KIND_META[kind].label}</span>
        <span>{due}</span>
        {badge}
      </div>
    </div>
  );
}

/** Existing task on the left, new Canvas item on the right. */
function DuplicateCompare({
  item,
  itemModule,
  similar,
  chosen,
  chosenModule,
  disabled,
  editing,
  onToggleEdit,
  onPick,
  now,
}: {
  item: CanvasPendingItem;
  itemModule: Module | null;
  similar: Task[];
  chosen: Task;
  chosenModule: Module | null;
  disabled: boolean;
  editing: boolean;
  onToggleEdit: () => void;
  onPick: (taskId: ID) => void;
  now: Date;
}) {
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3">
      <CompareSide
        label="Your task"
        title={
          similar.length > 1 ? (
            <Select<ID>
              ariaLabel="Similar task"
              searchable={false}
              disabled={disabled}
              className="w-full min-w-0"
              value={chosen.id}
              onChange={onPick}
              options={similar.map((task) => ({ value: task.id, label: task.title }))}
            />
          ) : (
            chosen.title
          )
        }
        module={chosenModule}
        kind={chosen.kind}
        due={formatDueLabel(chosen.due, chosen.allDay, now, chosen.status === "done")}
        badge={chosen.status === "done" && <Badge tone="success">Done</Badge>}
      />
      <CompareSide
        isNew
        label="From Canvas"
        title={item.title}
        module={itemModule}
        kind={item.kind}
        due={formatDueLabel(item.due, item.allDay, now, item.submitted)}
        badge={item.submitted && <Badge tone="success">Submitted</Badge>}
        action={
          <button
            type="button"
            aria-expanded={editing}
            aria-label={`Edit ${item.title}`}
            disabled={disabled}
            onClick={onToggleEdit}
            className="pressable -m-3 shrink-0 rounded-xl p-3 text-text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-50"
          >
            {editing ? "Close" : "Edit"}
          </button>
        }
      />
    </div>
  );
}

export interface CanvasReviewRowProps {
  entry: ReviewEntry;
  module: Module | null;
  modules: Module[];
  now: Date;
  selected: boolean;
  busyKey: string | null;
  onToggleSelected: () => void;
  onUpdate: (patch: CanvasPendingPatch) => Promise<void>;
  onAdd: () => Promise<void>;
  onLink: (taskId: ID) => Promise<void>;
  onDismiss: () => Promise<void>;
}

/** One pending Canvas item: review actions, optional edit area and similar task info. */
export function CanvasReviewRow({
  entry,
  module,
  modules,
  now,
  selected,
  busyKey,
  onToggleSelected,
  onUpdate,
  onAdd,
  onLink,
  onDismiss,
}: CanvasReviewRowProps) {
  const { item, similar } = entry;
  const [editing, setEditing] = useState(false);
  const [pickedTaskId, setPickedTaskId] = useState<ID>(() => similar[0]?.id ?? "");
  const [titleSaveRef] = useState<TitleSaveRef>(() => ({ current: null }));
  const chosenTask = similar.find((task) => task.id === pickedTaskId) ?? similar[0] ?? null;
  const disabled = busyKey !== null;

  const adding = busyKey === `add:${item.id}`;
  const linking = busyKey === `link:${item.id}`;
  const dismissing = busyKey === `dismiss:${item.id}`;

  const runAfterTitleSave = (action: () => Promise<void>): void => {
    void (async () => {
      await titleSaveRef.current;
      await action();
    })();
  };

  const meta = (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-text-muted">
      {module ? <ModuleBadge module={module} /> : <span>No module</span>}
      <span>{KIND_META[item.kind].label}</span>
      <span className={item.due && !item.allDay ? "num" : undefined}>
        {formatDueLabel(item.due, item.allDay, now, item.submitted)}
      </span>
      {item.submitted && <Badge tone="success">Submitted</Badge>}
    </span>
  );

  const moduleOptions = module && !modules.some((mod) => mod.id === module.id)
    ? [...modules, module]
    : modules;
  const moduleSelectOptions: SelectOption<string>[] = [
    { value: "", label: "No module" },
    ...moduleOptions.map((mod) => ({
      value: mod.id,
      label: `${mod.code} — ${mod.name}`,
    })),
  ];

  const notesToAdd = notesFromCanvas(item);
  const dueValue = parseDueValue(item.due);
  const dueDate = dueValue.date;
  const dueTime = item.allDay ? "" : dueValue.time;

  const handleDateChange = (value: string): void => {
    if (value === "") {
      void onUpdate({ due: null, allDay: false });
      return;
    }
    void onUpdate({
      due: combineDateTime(value, dueTime === "" ? "23:59" : dueTime),
      allDay: dueTime === "",
    });
  };

  const handleTimeChange = (value: string): void => {
    if (dueDate === "") return;
    void onUpdate({
      due: combineDateTime(dueDate, value === "" ? "23:59" : value),
      allDay: value === "",
    });
  };

  const editArea = (
    <Collapse open={editing}>
      <div className="flex flex-col gap-2 px-px pb-1 pt-1">
        <TitleInput
          key={item.title}
          initialTitle={item.title}
          disabled={disabled}
          onSave={(title) => onUpdate({ title })}
          saveRef={titleSaveRef}
        />
        <div className="surface-card divide-hairline">
          <PropertyRow icon={BookOpen} label="Module">
            <Select<string>
              ariaLabel="Module"
              variant="ghost"
              searchable
              disabled={disabled}
              className={GHOST_CONTROL_CLASS}
              value={item.moduleId ?? ""}
              onChange={(value) => {
                void onUpdate({ moduleId: value || null });
              }}
              options={moduleSelectOptions}
            />
          </PropertyRow>
          <PropertyRow icon={Tag} label="Type">
            <Select<TaskKind>
              ariaLabel="Task type"
              variant="ghost"
              searchable
              disabled={disabled}
              className={GHOST_CONTROL_CLASS}
              value={item.kind}
              onChange={(kind) => {
                void onUpdate({ kind });
              }}
              options={KIND_OPTIONS}
            />
          </PropertyRow>
          <PropertyRow icon={Flag} label="Priority">
            <Select<PriorityValue>
              ariaLabel="Priority"
              variant="ghost"
              searchable={false}
              disabled={disabled}
              className={GHOST_CONTROL_CLASS}
              value={String(item.priority) as PriorityValue}
              onChange={(value) => {
                void onUpdate({ priority: Number(value) as Priority });
              }}
              options={PRIORITY_OPTIONS}
            />
          </PropertyRow>
          <PropertyRow icon={CalendarDays} label="Due">
            <DatePicker
              ariaLabel="Due date"
              variant="ghost"
              clearable
              disabled={disabled}
              placeholder="No date"
              className={GHOST_CONTROL_CLASS}
              value={dueDate}
              onChange={handleDateChange}
            />
            {dueDate !== "" && (
              <TimePicker
                ariaLabel="Due time"
                variant="ghost"
                disabled={disabled}
                emptyLabel="All day"
                step={30}
                className={GHOST_CONTROL_CLASS}
                value={dueTime}
                onChange={handleTimeChange}
              />
            )}
          </PropertyRow>
        </div>
        {notesToAdd !== "" ? (
          <div className="flex flex-col gap-1 px-1">
            <p className="text-xs font-medium text-text-muted">
              {chosenTask?.notes.trim()
                ? "Canvas summary (merging keeps your own notes)"
                : "Notes to add"}
            </p>
            <p className="whitespace-pre-line break-words text-xs leading-relaxed">
              {notesToAdd}
            </p>
          </div>
        ) : item.notes.trim() !== "" ? (
          <div className="flex flex-col gap-1 px-1">
            <p className="text-xs font-medium text-text-muted">
              Canvas description (not added to notes)
            </p>
            <p className="whitespace-pre-line line-clamp-4 break-words text-xs leading-relaxed text-text-muted">
              {item.notes}
            </p>
          </div>
        ) : null}
      </div>
    </Collapse>
  );

  if (chosenTask) {
    return (
      <li className="flex min-w-0 flex-col gap-3 px-4 py-4 sm:px-5">
        <DuplicateCompare
          item={item}
          itemModule={module}
          similar={similar}
          chosen={chosenTask}
          chosenModule={modules.find((mod) => mod.id === chosenTask.moduleId) ?? null}
          disabled={disabled}
          editing={editing}
          onToggleEdit={() => setEditing((value) => !value)}
          onPick={setPickedTaskId}
          now={now}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="primary"
            size="sm"
            loading={linking}
            disabled={disabled}
            onClick={() => runAfterTitleSave(() => onLink(chosenTask.id))}
          >
            Merge
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={adding}
            disabled={disabled}
            onClick={() => runAfterTitleSave(onAdd)}
          >
            Add as separate
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={dismissing}
            disabled={disabled}
            onClick={() => runAfterTitleSave(onDismiss)}
          >
            Dismiss
          </Button>
        </div>
        {editArea}
      </li>
    );
  }

  return (
    <li className="flex min-w-0 flex-col gap-2 px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-start gap-2">
        <Checkbox
          checked={selected}
          onChange={() => onToggleSelected()}
          ariaLabel={`Select ${item.title}`}
          disabled={disabled}
          className="mt-0.5"
        />
        <RowTitleToggle
          title={item.title}
          meta={meta}
          expanded={editing}
          disabled={disabled}
          onToggle={() => setEditing((value) => !value)}
          className="flex-1"
        />
        <Button
          variant="ghost"
          size="icon"
          loading={adding}
          disabled={disabled}
          aria-label={`Add ${item.title}`}
          onClick={() => runAfterTitleSave(onAdd)}
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        />
        <Button
          variant="ghost"
          size="icon"
          loading={dismissing}
          disabled={disabled}
          aria-label={`Dismiss ${item.title}`}
          onClick={() => runAfterTitleSave(onDismiss)}
          leftIcon={<X className="h-4 w-4" aria-hidden="true" />}
        />
      </div>
      {editArea}
    </li>
  );
}

export default CanvasReviewRow;
