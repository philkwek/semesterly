// Per task-type reminder settings, legacy migration and per-task override
// normalisation. Pure data helpers shared by the data layer and reminder logic.

import {
  MAX_REMINDERS,
  TASK_KINDS,
  type ReminderByKind,
  type TaskKind,
  type TaskReminder,
  type TaskReminderItem,
  type TypeReminderSetting,
} from "@/lib/types";

export const DEFAULT_REMINDER_OFFSET_MINUTES = 1440;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function defaultTypeSetting(kind: TaskKind): TypeReminderSetting {
  const enabled = kind === "assignment" || kind === "quiz" || kind === "exam";
  return { enabled, offsets: [DEFAULT_REMINDER_OFFSET_MINUTES] };
}

/**
 * Default per task-type reminders: assignments, quizzes and exams get a 1-day
 * reminder; every other kind (including events) is off with a 1-day default
 * offset ready to enable.
 */
export function defaultReminderByKind(): ReminderByKind {
  const out = {} as ReminderByKind;
  for (const kind of TASK_KINDS) out[kind] = defaultTypeSetting(kind);
  return out;
}

/** Normalises a list of reminder offsets: finite integers > 0, deduped, descending, max 3. */
export function normalizeReminderOffsets(
  raw: unknown,
  fallback: number[] = [DEFAULT_REMINDER_OFFSET_MINUTES],
): number[] {
  if (!Array.isArray(raw)) return [...fallback];
  const unique = new Set<number>();
  for (const value of raw) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (!Number.isInteger(value) || value <= 0) continue;
    unique.add(value);
  }
  const offsets = Array.from(unique)
    .sort((a, b) => b - a)
    .slice(0, MAX_REMINDERS);
  // An explicit (possibly empty) list is respected: the user may remove every time.
  return offsets;
}

function normalizeTypeSetting(
  raw: unknown,
  fallback: TypeReminderSetting,
): TypeReminderSetting {
  if (!isRecord(raw)) return { enabled: fallback.enabled, offsets: [...fallback.offsets] };
  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : fallback.enabled;
  const offsets = normalizeReminderOffsets(raw.offsets, fallback.offsets);
  return { enabled, offsets };
}

/**
 * Resolves the reminder settings from a (possibly legacy) settings object:
 * - a stored `reminders` object is preserved and normalised kind by kind;
 * - otherwise the legacy `notifyMinutesBefore` (> 0) enables that lead time for
 *   all 8 non-event kinds, with events off;
 * - otherwise the defaults are returned.
 */
export function migrateReminderSettings(source: unknown): ReminderByKind {
  const defaults = defaultReminderByKind();
  const raw = isRecord(source) ? source : {};

  if (isRecord(raw.reminders)) {
    const stored = raw.reminders;
    const out = {} as ReminderByKind;
    for (const kind of TASK_KINDS) {
      out[kind] = normalizeTypeSetting(stored[kind], defaults[kind]);
    }
    return out;
  }

  const legacy = raw.notifyMinutesBefore;
  if (typeof legacy === "number" && Number.isFinite(legacy) && legacy > 0) {
    const out = {} as ReminderByKind;
    for (const kind of TASK_KINDS) {
      out[kind] = { enabled: kind !== "event", offsets: [legacy] };
    }
    return out;
  }

  return defaults;
}

function normalizeReminderItem(raw: unknown): TaskReminderItem | null {
  if (!isRecord(raw)) return null;
  if (raw.type === "before") {
    const minutes = raw.minutes;
    if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) return null;
    return { type: "before", minutes };
  }
  if (raw.type === "at") {
    if (typeof raw.at !== "string" || raw.at.trim().length === 0) return null;
    if (Number.isNaN(Date.parse(raw.at))) return null;
    return { type: "at", at: raw.at };
  }
  return null;
}

/**
 * Normalises a per-task reminder override. Returns null when the value is not
 * a valid TaskReminder (unknown mode or non-object), so callers can drop it.
 */
export function normalizeTaskReminder(raw: unknown): TaskReminder | null {
  if (!isRecord(raw)) return null;
  const mode = raw.mode;
  if (mode !== "default" && mode !== "off" && mode !== "custom") return null;

  const items: TaskReminderItem[] = [];
  if (Array.isArray(raw.items)) {
    for (const candidate of raw.items) {
      const item = normalizeReminderItem(candidate);
      if (!item) continue;
      items.push(item);
      if (items.length >= MAX_REMINDERS) break;
    }
  }
  return { mode, items };
}
