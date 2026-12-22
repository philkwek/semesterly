// Validates the collections of a backup file before they replace the user's data.

import { MODULE_COLORS } from "@/lib/colors";
import { TASK_KINDS } from "@/lib/types";
import type { AutomationRule, ClassSlot, Module, Semester, Task } from "@/lib/types";
import {
  normalizeTask,
  parseCanvasPendingList,
  parseNoteList,
  type BackendData,
} from "./backend";

type Entry = Record<string, unknown>;
type Check = (value: unknown) => boolean;
/** [is it usable, value to use when it is not] */
type Defaults = Record<string, [Check, unknown]>;

const isRecord = (v: unknown): v is Entry => typeof v === "object" && v !== null && !Array.isArray(v);
const text: Check = (v) => typeof v === "string";
const bool: Check = (v) => typeof v === "boolean";
const num: Check = (v) => Number.isFinite(v);
const textOrNull: Check = (v) => v === null || typeof v === "string";
const day: Check = (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 7;
const date: Check = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v);
const time: Check = (v) => typeof v === "string" && /^\d{1,2}:\d{2}/.test(v);
/** Absent or null is fine; a value the app cannot read as a date is not. */
const optionalDateTime: Check = (v) =>
  v === undefined || v === null || (typeof v === "string" && !Number.isNaN(Date.parse(v)));
const list = (item: Check): Check => (v) => Array.isArray(v) && v.every(item);
const oneOf = (values: readonly unknown[]): Check => (v) => values.includes(v);

function entries(name: string, value: unknown): Entry[] {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid backup: "${name}" must be an array.`);
  }
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string") {
      throw new Error(`Invalid backup: every entry in "${name}" must be an object with a string id.`);
    }
    // Firestore cannot store these as document ids.
    if (item.id === "" || item.id.includes("/")) {
      throw new Error(`Invalid backup: an entry in "${name}" has an empty id or one containing "/".`);
    }
  }
  return value as Entry[];
}

function collection<T>(
  name: string,
  value: unknown,
  required: Record<string, Check>,
  defaults: Defaults,
): T[] {
  return entries(name, value).map((item) => {
    for (const [field, ok] of Object.entries(required)) {
      if (!ok(item[field])) {
        throw new Error(`Invalid backup: an entry in "${name}" has a missing or invalid "${field}".`);
      }
    }
    const next = { ...item };
    for (const [field, [ok, fallback]] of Object.entries(defaults)) {
      if (!ok(next[field])) next[field] = fallback;
    }
    return next as T;
  });
}

/** Notes and Canvas items are absent from older backups. */
function parsed<T>(name: string, value: unknown, parse: (raw: unknown) => T[]): T[] {
  if (value === undefined) return [];
  const raw = entries(name, value);
  const result = parse(raw);
  if (result.length !== raw.length) {
    throw new Error(`Invalid backup: an entry in "${name}" is missing required fields.`);
  }
  return result;
}

const createdAt: Defaults = { createdAt: [text, ""] };
const priority: [Check, unknown] = [oneOf([1, 2, 3, 4]), 3];
const kind: [Check, unknown] = [oneOf(TASK_KINDS), "todo"];

export function parseBackupData(raw: Entry): Omit<BackendData, "settings"> {
  return {
    semesters: collection<Semester>(
      "semesters",
      raw.semesters,
      { startDate: date, teachingWeeks: num, recessAfterWeek: num, examWeeks: num },
      { ...createdAt, name: [text, ""], school: [text, "Other"], hasReadingWeek: [bool, false] },
    ),
    modules: collection<Module>(
      "modules",
      raw.modules,
      { semesterId: text, code: text },
      {
        ...createdAt,
        name: [text, ""],
        color: [oneOf(MODULE_COLORS), "slate"],
        archived: [bool, false],
      },
    ),
    tasks: collection<Task>(
      "tasks",
      raw.tasks,
      { semesterId: text, title: text, due: optionalDateTime, start: optionalDateTime },
      {
        ...createdAt,
        updatedAt: [text, ""],
        moduleId: [textOrNull, null],
        notes: [text, ""],
        kind,
        status: [oneOf(["todo", "doing", "done"]), "todo"],
        priority,
        due: [textOrNull, null],
        allDay: [bool, false],
        subtasks: [list(isRecord), []],
        source: [oneOf(["manual", "automation", "canvas", "nusmods"]), "manual"],
      },
    ).map(normalizeTask),
    rules: collection<AutomationRule>(
      "rules",
      raw.rules,
      {
        semesterId: text,
        titleTemplate: text,
        dueTime: time,
        weeks: list(num),
        days: list(day),
        excludedKeys: list(text),
      },
      {
        ...createdAt,
        updatedAt: [text, ""],
        moduleId: [textOrNull, null],
        enabled: [bool, false],
        kind,
        priority,
        notes: [text, ""],
      },
    ),
    slots: collection<ClassSlot>(
      "slots",
      raw.slots,
      { semesterId: text, moduleId: text, day, start: time, end: time, weeks: list(num) },
      {
        ...createdAt,
        lessonType: [text, "Other"],
        classNo: [text, ""],
        venue: [text, ""],
        source: [oneOf(["manual", "nusmods"]), "manual"],
      },
    ),
    canvasPending: parsed("canvasPending", raw.canvasPending, parseCanvasPendingList),
    notes: parsed("notes", raw.notes, parseNoteList),
  };
}
