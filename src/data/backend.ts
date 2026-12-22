// Storage backend contract used by the data provider.
// Two implementations exist: LocalBackend (localStorage) and FirestoreBackend.

import { AI_LIMITS } from "@/lib/ai/contract";
import { safeHttpUrl } from "@/lib/ai/validate";
import {
  SYNCED_TASK_FIELDS,
  TASK_KINDS,
  type AnnouncementSuggestion,
  type CanvasPendingItem,
  type Note,
  type Priority,
  type SyncedTaskField,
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

/** Stored data: the snapshot without its `ready` and `synced` flags. */
export type BackendData = Omit<DataSnapshot, "ready" | "synced">;

/** What a backend emits. */
export type BackendSnapshot = BackendData & Pick<DataSnapshot, "synced">;

export type NotePatch = Partial<Pick<Note, "title" | "body" | "week" | "taskIds" | "updatedAt">>;

export interface Backend {
  /** Subscribe to all data for the current user. Returns an unsubscribe function. */
  subscribe(onChange: (data: BackendSnapshot) => void): () => void;
  /** `waitForServer` keeps the promise open until the server answers, even offline. */
  put(collection: CollectionName, doc: BackendDoc, waitForServer?: boolean): Promise<void>;
  /** Writes only the given fields and never recreates a deleted note. Waits for the server. */
  patchNote(id: string, fields: NotePatch): Promise<void>;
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
    canvasPending: [],
    notes: [],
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

/** Parses one stored pending Canvas item; drops anything malformed. */
export function parseCanvasPending(raw: unknown): CanvasPendingItem | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  const ref = str(raw.ref);
  const semesterId = str(raw.semesterId);
  const title = str(raw.title);
  const kind = str(raw.kind);
  if (!id || !ref || !semesterId || title === null) return null;
  if (!kind || !(TASK_KINDS as readonly string[]).includes(kind)) return null;
  const editedRaw = Array.isArray(raw.userEdited) ? raw.userEdited : [];
  const userEdited = SYNCED_TASK_FIELDS.filter((field) => editedRaw.includes(field));
  const similar = isRecord(raw.similar) ? raw.similar : null;
  const similarKey = similar ? str(similar.key) : null;
  const summary = isRecord(raw.summary) ? raw.summary : null;
  const summaryKey = summary ? str(summary.key) : null;
  const summaryText = summary ? str(summary.text) : null;
  const createdAt = str(raw.createdAt) ?? "";
  return {
    id,
    ref,
    courseId: typeof raw.courseId === "number" ? raw.courseId : null,
    semesterId,
    moduleId: str(raw.moduleId),
    title,
    notes: str(raw.notes) ?? "",
    kind: kind as TaskKind,
    priority: [1, 2, 3, 4].includes(raw.priority as number) ? (raw.priority as Priority) : 3,
    due: str(raw.due),
    allDay: raw.allDay === true,
    ...(typeof raw.start === "string" ? { start: raw.start } : {}),
    submitted: raw.submitted === true,
    ...(userEdited.length > 0 ? { userEdited } : {}),
    ...(similar && similarKey
      ? { similar: { key: similarKey, taskId: str(similar.taskId) } }
      : {}),
    ...(summaryKey && summaryText !== null
      ? { summary: { key: summaryKey, text: summaryText } }
      : {}),
    createdAt,
    updatedAt: str(raw.updatedAt) ?? createdAt,
  };
}

/** Parses a stored list of pending Canvas items (absent in older data). */
export function parseCanvasPendingList(raw: unknown): CanvasPendingItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(parseCanvasPending)
    .filter((item): item is CanvasPendingItem => item !== null);
}

/** Parses one stored note; drops anything missing its ids. */
export function parseNote(raw: unknown): Note | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id);
  const semesterId = str(raw.semesterId);
  const moduleId = str(raw.moduleId);
  if (!id || !semesterId || !moduleId) return null;
  const createdAt = str(raw.createdAt) ?? "";
  const taskIds = Array.isArray(raw.taskIds)
    ? raw.taskIds.filter((value): value is string => typeof value === "string")
    : [];
  return {
    id,
    semesterId,
    moduleId,
    kind: raw.kind === "pad" ? "pad" : "note",
    title: str(raw.title) ?? "",
    body: str(raw.body) ?? "",
    week:
      typeof raw.week === "number" && Number.isFinite(raw.week) ? raw.week : null,
    taskIds,
    createdAt,
    updatedAt: str(raw.updatedAt) ?? createdAt,
  };
}

/** Parses a stored list of notes (absent in older data). */
export function parseNoteList(raw: unknown): Note[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseNote).filter((item): item is Note => item !== null);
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

  return {
    activeSemesterId:
      typeof source.activeSemesterId === "string" ? source.activeSemesterId : DEFAULT_SETTINGS.activeSemesterId,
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
      ...(Array.isArray(canvasSource.excludedRefs)
        ? {
            excludedRefs: canvasSource.excludedRefs.filter(
              (value): value is string => typeof value === "string",
            ),
          }
        : {}),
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
    noteTitleHeading:
      typeof source.noteTitleHeading === "boolean"
        ? source.noteTitleHeading
        : DEFAULT_SETTINGS.noteTitleHeading,
    noteEditingMode:
      source.noteEditingMode === "live" || source.noteEditingMode === "plain"
        ? source.noteEditingMode
        : DEFAULT_SETTINGS.noteEditingMode,
    noteHeadingFont:
      source.noteHeadingFont === "mono" || source.noteHeadingFont === "sans"
        ? source.noteHeadingFont
        : DEFAULT_SETTINGS.noteHeadingFont,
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
      ...(settings.canvas.excludedRefs
        ? { excludedRefs: [...settings.canvas.excludedRefs] }
        : {}),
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

/** Settings as written to a backup file: the Canvas token stays out. */
export function settingsForBackup(settings: UserSettings): UserSettings {
  return { ...settings, canvas: { ...settings.canvas, token: null } };
}

/**
 * Settings to apply from a backup. One without a token keeps the current token,
 * but only for the same Canvas host, so a backup can't redirect it elsewhere.
 */
export function settingsFromBackup(imported: UserSettings, current: UserSettings): UserSettings {
  const host = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();
  if (imported.canvas.token || host(imported.canvas.baseUrl) !== host(current.canvas.baseUrl)) {
    return imported;
  }
  return { ...imported, canvas: { ...imported.canvas, token: current.canvas.token } };
}

/**
 * Keeps a valid per-task `reminder` override, `userEdited` list and `canvasRefs`
 * on a stored task and drops invalid ones.
 */
export function normalizeTask(raw: Task): Task {
  return normalizeCanvasRefs(normalizeUserEdited(normalizeReminder(raw)));
}

function normalizeCanvasRefs(task: Task): Task {
  if (!("canvasRefs" in task)) return task;
  const value: unknown = task.canvasRefs;
  const refs = Array.isArray(value)
    ? value.filter((ref): ref is string => typeof ref === "string")
    : [];
  if (Array.isArray(value) && refs.length > 0 && refs.length === value.length) return task;
  const rest = { ...task };
  if (refs.length > 0) rest.canvasRefs = refs;
  else delete rest.canvasRefs;
  return rest;
}

function normalizeReminder(raw: Task): Task {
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

function normalizeUserEdited(task: Task): Task {
  if (!("userEdited" in task)) return task;
  const value: unknown = task.userEdited;
  const list = Array.isArray(value) ? value : [];
  const known = SYNCED_TASK_FIELDS.filter((field: SyncedTaskField) => list.includes(field));
  if (known.length > 0 && known.length === list.length) return task;
  const rest = { ...task };
  if (known.length > 0) rest.userEdited = known;
  else delete rest.userEdited;
  return rest;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
