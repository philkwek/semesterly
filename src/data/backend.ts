// Storage backend contract used by the data provider.
// Two implementations exist: LocalBackend (localStorage) and FirestoreBackend.

import type { UserSettings } from "@/lib/types";
import {
  DEFAULT_SETTINGS,
  type CollectionName,
  type DataSnapshot,
} from "./contract";
import { normalizeAccent } from "@/lib/accent";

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
    accentColor: normalizeAccent(source.accentColor),
    showWeekends:
      typeof source.showWeekends === "boolean" ? source.showWeekends : DEFAULT_SETTINGS.showWeekends,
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
    },
    onboarded: typeof source.onboarded === "boolean" ? source.onboarded : DEFAULT_SETTINGS.onboarded,
  };
}

/** Deep clone settings so callers can never mutate shared state. */
export function cloneSettings(settings: UserSettings): UserSettings {
  return {
    ...settings,
    canvas: { ...settings.canvas, courseMap: { ...(settings.canvas.courseMap ?? {}) } },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
