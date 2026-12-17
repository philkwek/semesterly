// Storage backend contract used by the data provider.
// Two implementations exist: LocalBackend (localStorage) and FirestoreBackend.

import { AI_LIMITS } from "@/lib/ai/contract";
import { safeHttpUrl } from "@/lib/ai/validate";
import {
  TASK_KINDS,
  type AnnouncementSuggestion,
  type Task,
  type TaskKind,
  type UserSettings,
} from "@/lib/types";
import {
  migrateReminderSettings,
  normalizeTaskReminder,
} from "@/lib/reminderSettings";
import {
  DEFAULT_SETTINGS,
  type CollectionName,
  type DataSnapshot,
} from "./contract";

/** A stored document always carries its id; the rest is persisted verbatim. */
export type BackendDoc = { id: string } & Record<string, unknown>;

/** Snapshot payload without the `ready` flag (owned by the provider). */
export type BackendData = Omit<DataSnapshot, "ready">;

export interface Backend {
  /** Subscribe to all data for the current user. Returns an unsubscribe function. */
  subscribe(onChange: (data: BackendData) => void): () => void;
  put(collection: CollectionName, doc: BackendDoc): Promise<void>;
  putMany(collection: CollectionName, docs: BackendDoc[]): Promise<void>;
  remove(collection: CollectionName, id: string): Promise<void>;
  removeMany(collection: CollectionName, ids: string[]): Promise<void>;
  putSettings(settings: UserSettings): Promise<void>;
  replaceAll(data: BackendData): Promise<void>;
}

/** Empty snapshot data with default settings (fresh objects). */
export function emptyData(): BackendData {
  return {
    semesters: [],
    modules: [],
    tasks: [],
    rules: [],
    slots: [],
    settings: mergeSettings(undefined),
  };
}

const MAX_SEEN_ANNOUNCEMENTS = AI_LIMITS.seenAnnouncementsMax;
const MAX_INBOX = AI_LIMITS.inboxMax;

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Parses one stored inbox entry; drops anything malformed. */
export function parseAnnouncementSuggestion(raw: unknown): AnnouncementSuggestion | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  const announcementId = typeof raw.announcementId === "number" ? raw.announcementId : null;
  const createdAt = str(raw.createdAt);
  if (!id || announcementId === null || !createdAt) return null;
  const base = {
    id,
    announcementId,
    announcementTitle: str(raw.announcementTitle) ?? "",
    htmlUrl: safeHttpUrl(raw.htmlUrl),
    moduleId: str(raw.moduleId),
    quote: str(raw.quote) ?? "",
    createdAt,
  };
  const allDay = raw.allDay === true;
  if (raw.type === "update") {
    const taskId = str(raw.taskId);
    const newDue = str(raw.newDue);
    if (!taskId || !newDue) return null;
    return {
      ...base,
      type: "update",
      taskId,
      taskTitle: str(raw.taskTitle) ?? "",
      oldDue: str(raw.oldDue),
      newDue,
      allDay,
      reason: str(raw.reason) ?? "",
    };
  }
  if (raw.type === "create") {
    const title = str(raw.title);
    const due = str(raw.due);
    const kind = str(raw.kind);
    if (!title || !due || !kind || !(TASK_KINDS as readonly string[]).includes(kind)) return null;
    return { ...base, type: "create", title, kind: kind as TaskKind, due, allDay };
  }
  return null;
}

/**
 * Merge a (possibly partial / legacy) stored settings object over DEFAULT_SETTINGS.
 * `canvas` is deep-merged so missing canvas keys always fall back to defaults.
 */
export function mergeSettings(raw: unknown): UserSettings {
  const source = isRecord(raw) ? raw : {};
  const canvasSource = isRecord(source.canvas) ? source.canvas : {};
  const courseMapSource = isRecord(canvasSource.courseMap) ? canvasSource.courseMap : {};
  const courseMap: Record<string, string> = {};
  for (const [key, value] of Object.entries(courseMapSource)) {
    if (typeof value === "string") courseMap[key] = value;
  }

  const theme = source.theme;
  return {
    activeSemesterId:
      typeof source.activeSemesterId === "string" ? source.activeSemesterId : DEFAULT_SETTINGS.activeSemesterId,
    theme: theme === "light" || theme === "dark" || theme === "system" ? theme : DEFAULT_SETTINGS.theme,
    showWeekends:
      typeof source.showWeekends === "boolean" ? source.showWeekends : DEFAULT_SETTINGS.showWeekends,
    weekStartsOn:
      source.weekStartsOn === "sunday" || source.weekStartsOn === "monday"
        ? source.weekStartsOn
        : DEFAULT_SETTINGS.weekStartsOn,
    reminders: migrateReminderSettings(source),
    notifyMinutesBefore:
      typeof source.notifyMinutesBefore === "number" && Number.isFinite(source.notifyMinutesBefore)
        ? source.notifyMinutesBefore
        : DEFAULT_SETTINGS.notifyMinutesBefore,
    canvas: {
      baseUrl:
        typeof canvasSource.baseUrl === "string"
          ? canvasSource.baseUrl
          : DEFAULT_SETTINGS.canvas.baseUrl,
      token: typeof canvasSource.token === "string" ? canvasSource.token : null,
      lastSyncAt:
        typeof canvasSource.lastSyncAt === "string" ? canvasSource.lastSyncAt : null,
      courseMap,
      includeEvents:
        typeof canvasSource.includeEvents === "boolean"
          ? canvasSource.includeEvents
          : DEFAULT_SETTINGS.canvas.includeEvents,
      ...(Array.isArray(canvasSource.seenAnnouncementIds)
        ? {
            seenAnnouncementIds: canvasSource.seenAnnouncementIds
              .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
              .slice(-MAX_SEEN_ANNOUNCEMENTS),
          }
        : {}),
      ...(Array.isArray(canvasSource.announcementInbox)
        ? {
            announcementInbox: canvasSource.announcementInbox
              .map(parseAnnouncementSuggestion)
              .filter((item): item is AnnouncementSuggestion => item !== null)
              .slice(-MAX_INBOX),
          }
        : {}),
    },
    onboarded: typeof source.onboarded === "boolean" ? source.onboarded : DEFAULT_SETTINGS.onboarded,
    ai: {
      enabled:
        isRecord(source.ai) && typeof source.ai.enabled === "boolean"
          ? source.ai.enabled
          : DEFAULT_SETTINGS.ai.enabled,
    },
  };
}

/** Deep clone settings so callers can never mutate shared state. */
export function cloneSettings(settings: UserSettings): UserSettings {
  const reminders = {} as UserSettings["reminders"];
  for (const kind of TASK_KINDS) {
    const entry = settings.reminders?.[kind];
    reminders[kind] = {
      enabled: entry?.enabled ?? false,
      offsets: [...(entry?.offsets ?? [])],
    };
  }
  return {
    ...settings,
    reminders,
    canvas: {
      ...settings.canvas,
      courseMap: { ...(settings.canvas.courseMap ?? {}) },
      ...(settings.canvas.seenAnnouncementIds
        ? { seenAnnouncementIds: [...settings.canvas.seenAnnouncementIds] }
        : {}),
      ...(settings.canvas.announcementInbox
        ? { announcementInbox: settings.canvas.announcementInbox.map((item) => ({ ...item })) }
        : {}),
    },
    ai: { ...settings.ai },
  };
}

/**
 * Keeps a valid per-task `reminder` override on a stored task and drops an
 * invalid one (the task then falls back to its kind's default reminders).
 */
export function normalizeTask(raw: Task): Task {
  const source = raw as Task & { reminder?: unknown };
  const reminder = normalizeTaskReminder(source.reminder);
  if (reminder) return { ...raw, reminder };
  if ("reminder" in source) {
    const rest = { ...source };
    delete rest.reminder;
    return rest;
  }
  return raw;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
