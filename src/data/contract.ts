// Contract between the data layer (src/data/*) and the UI.
// UI code imports ONLY `useData`, `useAuth` (from "@/data/provider") and these types.

import type {
  AiSettings,
  AutomationRule,
  CanvasPendingItem,
  CanvasSettings,
  ClassSlot,
  ID,
  Module,
  Note,
  Semester,
  Task,
  UserSettings,
} from "@/lib/types";
import { defaultReminderByKind } from "@/lib/reminderSettings";

export type CollectionName =
  | "semesters"
  | "modules"
  | "tasks"
  | "rules"
  | "slots"
  | "canvasPending"
  | "notes";

export interface DataSnapshot {
  /** false until the first load from storage completes. */
  ready: boolean;
  /** true only while every collection is confirmed by the server (always true for local storage). */
  synced: boolean;
  semesters: Semester[];
  modules: Module[];
  tasks: Task[];
  rules: AutomationRule[];
  slots: ClassSlot[];
  /** New Canvas items waiting for review. */
  canvasPending: CanvasPendingItem[];
  notes: Note[];
  settings: UserSettings;
}

/** New-entity input: id/createdAt/updatedAt are filled by the store. */
export type NewSemester = Omit<Semester, "id" | "createdAt">;
export type NewModule = Omit<Module, "id" | "createdAt">;
export type NewTask = Omit<Task, "id" | "createdAt" | "updatedAt">;
export type NewRule = Omit<AutomationRule, "id" | "createdAt" | "updatedAt">;
export type NewSlot = Omit<ClassSlot, "id" | "createdAt">;
export type NewNote = Omit<Note, "id" | "kind" | "createdAt" | "updatedAt">;

export type UserSettingsPatch = Omit<Partial<UserSettings>, "canvas" | "ai"> & {
  canvas?: Partial<CanvasSettings>;
  ai?: Partial<AiSettings>;
};

/** Fields the user can edit while reviewing a Canvas item. */
export type CanvasPendingPatch = Partial<
  Pick<CanvasPendingItem, "title" | "moduleId" | "kind" | "priority" | "due" | "allDay">
>;

export interface DataActions {
  /** Current data, for async code that must not act on a stale render. */
  getSnapshot(): DataSnapshot;

  addSemester(input: NewSemester): Promise<Semester>;
  updateSemester(id: ID, patch: Partial<Semester>): Promise<void>;
  deleteSemester(id: ID): Promise<void>; // cascades modules/tasks/rules/slots/notes of that semester

  addModule(input: NewModule): Promise<Module>;
  updateModule(id: ID, patch: Partial<Module>): Promise<void>;
  deleteModule(id: ID): Promise<void>; // cascades its tasks/rules/slots/notes

  addTask(input: NewTask): Promise<Task>;
  updateTask(id: ID, patch: Partial<Task>): Promise<void>; // sets updatedAt; sets/clears completedAt when status changes to/from "done"; records hand-edited synced fields in userEdited
  deleteTask(id: ID): Promise<void>; // if task.source==="automation", also adds its occurrence key to the rule's excludedKeys; if it came from or is linked to Canvas, adds those refs to settings.canvas.excludedRefs
  /** Undo of deleteTask: re-inserts the task and lifts the exclusion deleteTask added. */
  restoreTask(task: Task): Promise<void>;
  /** Bulk insert/update in one write batch (used by sync + automation materialisation). */
  bulkUpsertTasks(tasks: Array<Task>): Promise<void>;
  bulkDeleteTasks(ids: ID[]): Promise<void>;

  /** Stores the pending changes from a Canvas sync. */
  saveCanvasPending(upsert: CanvasPendingItem[], removeIds: ID[]): Promise<void>;
  /** Edits a pending item; changed fields are kept by later syncs. */
  updateCanvasPending(id: ID, patch: CanvasPendingPatch): Promise<void>;
  /** Stores AI check results, skipping items that changed since `updatedAt`. */
  setCanvasSimilar(
    results: Array<{ id: ID; updatedAt: string; key: string; taskId: ID | null }>,
  ): Promise<void>;
  /**
   * Stores AI summaries of Canvas descriptions. If an item became a task while
   * its summary was being written, the task's notes get it, if still empty.
   */
  setCanvasSummaries(results: Array<{ id: ID; key: string; text: string }>): Promise<void>;
  /** Turns pending items into tasks. Returns how many were added. */
  addCanvasPending(ids: ID[]): Promise<number>;
  /** Merges a pending item into an existing task: links it and fills in only missing details. */
  linkCanvasPending(id: ID, taskId: ID): Promise<void>;
  /** Removes pending items for good (adds them to settings.canvas.excludedRefs). */
  dismissCanvasPending(ids: ID[]): Promise<void>;
  /**
   * Undo of linkCanvasPending and dismissCanvasPending. Pass the task as it was
   * before a merge to take the filled-in details out again.
   */
  restoreCanvasPending(items: CanvasPendingItem[], before?: Task): Promise<void>;

  /**
   * Creates or updates a module's pad. The pad id is `padId(moduleId)`.
   * No-op if the module is no longer in the snapshot.
   */
  savePad(moduleId: ID, body: string): Promise<void>;
  addNote(input: NewNote, id?: ID): Promise<Note>; // kind "note"; callers pass an id to navigate before the write settles
  updateNote(
    id: ID,
    patch: Partial<Pick<Note, "title" | "body" | "week" | "taskIds">>,
  ): Promise<void>; // sets updatedAt; no-op if the note is gone
  deleteNote(id: ID): Promise<void>;
  /** Undo of deleteNote: re-inserts the note, keeping its id and timestamps. */
  restoreNote(note: Note): Promise<void>;

  addRule(input: NewRule): Promise<AutomationRule>;
  updateRule(id: ID, patch: Partial<AutomationRule>): Promise<void>;
  deleteRule(id: ID, opts?: { deleteFutureTasks?: boolean }): Promise<void>;

  addSlot(input: NewSlot): Promise<ClassSlot>;
  updateSlot(id: ID, patch: Partial<ClassSlot>): Promise<void>;
  deleteSlot(id: ID): Promise<void>;
  bulkAddSlots(inputs: NewSlot[]): Promise<ClassSlot[]>;

  updateSettings(patch: UserSettingsPatch): Promise<void>;

  /** Export everything as JSON (backup) and import (replace) it. */
  exportAll(): Promise<string>;
  importAll(json: string): Promise<void>;
}

export type DataContextValue = DataSnapshot & DataActions;

export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export interface AuthContextValue {
  /** "local" = Firebase env vars missing, data kept in this browser only. */
  mode: "firebase" | "local";
  /** true while Firebase resolves the initial auth state. */
  loading: boolean;
  user: AuthUser | null;
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
}

export const DEFAULT_SETTINGS: UserSettings = {
  activeSemesterId: null,
  showWeekends: true,
  weekStartsOn: "monday",
  reminders: defaultReminderByKind(),
  notifyMinutesBefore: 60,
  canvas: { baseUrl: "https://canvas.nus.edu.sg", token: null, lastSyncAt: null, courseMap: {}, includeEvents: true },
  onboarded: false,
  noteTitleHeading: false,
  noteEditingMode: "live",
  noteHeadingFont: "mono",
  ai: { enabled: false },
};
