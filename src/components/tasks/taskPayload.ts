// Turns the task editor's fields into what gets saved.

import { combineDateTime } from "@/lib/dates";
import type { ID, ISODate, Priority, Subtask, TaskKind, TaskReminder, TaskStatus } from "@/lib/types";
import { prepareReminderForSave } from "./reminderFormat";

export interface TaskFormValues {
  title: string;
  moduleId: ID | null;
  kind: TaskKind;
  priority: Priority;
  status: TaskStatus;
  dueDate: string;
  dueTime: string;
  notes: string;
  subtasks: Subtask[];
  focusToday: boolean;
  reminder: TaskReminder;
}

export function taskPayload(form: TaskFormValues, today: ISODate) {
  const noDate = form.dueDate === "";
  const allDay = noDate ? false : form.dueTime === "";
  return {
    title: form.title.trim(),
    moduleId: form.moduleId,
    kind: form.kind,
    status: form.status,
    priority: form.priority,
    due: noDate ? null : combineDateTime(form.dueDate, allDay ? "23:59" : form.dueTime),
    allDay,
    focusDate: form.focusToday ? today : null,
    reminder: prepareReminderForSave(form.reminder),
    subtasks: form.subtasks
      .map((subtask) => ({ ...subtask, title: subtask.title.trim() }))
      .filter((subtask) => subtask.title.length > 0),
    notes: form.notes,
  };
}

export type TaskPayload = ReturnType<typeof taskPayload>;

/**
 * Only the fields the user changed since the form opened, so saving does not
 * undo newer changes synced in meanwhile. `due` and `allDay` travel together.
 */
export function changedTaskFields(before: TaskPayload, after: TaskPayload): Partial<TaskPayload> {
  const differs = (key: keyof TaskPayload) =>
    JSON.stringify(before[key]) !== JSON.stringify(after[key]);
  const dueChanged = differs("due") || differs("allDay");
  return Object.fromEntries(
    (Object.keys(after) as (keyof TaskPayload)[])
      .filter((key) => (key === "due" || key === "allDay" ? dueChanged : differs(key)))
      .map((key) => [key, after[key]]),
  );
}
