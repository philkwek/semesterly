// Contract between the data layer (src/data/*) and the UI.
// UI code imports ONLY `useData`, `useAuth` (from "@/data/provider") and these types.

import type {
  AiSettings,
  AutomationRule,
  CanvasSettings,
  ClassSlot,
  ID,
  Module,
  Semester,
  Task,
  UserSettings,
} from "@/lib/types";
import { defaultReminderByKind } from "@/lib/reminderSettings";

export type CollectionName = "semesters" | "modules" | "tasks" | "rules" | "slots";

export interface DataSnapshot {
  /** false until the first load from storage completes. */
  ready: boolean;
  semesters: Semester[];
  modules: Module[];
  tasks: Task[];
  rules: AutomationRule[];
  slots: ClassSlot[];
  settings: UserSettings;
}

/** New-entity input: id/createdAt/updatedAt are filled by the store. */
export type NewSemester = Omit<Semester, "id" | "createdAt">;
export type NewModule = Omit<Module, "id" | "createdAt">;
export type NewTask = Omit<Task, "id" | "createdAt" | "updatedAt">;
export type NewRule = Omit<AutomationRule, "id" | "createdAt" | "updatedAt">;
export type NewSlot = Omit<ClassSlot, "id" | "createdAt">;

export type UserSettingsPatch = Omit<Partial<UserSettings>, "canvas" | "ai"> & {
  canvas?: Partial<CanvasSettings>;
  ai?: Partial<AiSettings>;
};

export interface DataActions {
  addSemester(input: NewSemester): Promise<Semester>;
  updateSemester(id: ID, patch: Partial<Semester>): Promise<void>;
  deleteSemester(id: ID): Promise<void>; // cascades modules/tasks/rules/slots of that semester

  addModule(input: NewModule): Promise<Module>;
  updateModule(id: ID, patch: Partial<Module>): Promise<void>;
  deleteModule(id: ID): Promise<void>; // cascades its tasks/rules/slots

  addTask(input: NewTask): Promise<Task>;
  updateTask(id: ID, patch: Partial<Task>): Promise<void>; // sets updatedAt; sets/clears completedAt when status changes to/from "done"; records hand-edited synced fields in userEdited
  deleteTask(id: ID): Promise<void>; // if task.source==="automation", also adds its occurrence key to the rule's excludedKeys; if "canvas", adds its sourceRef to settings.canvas.excludedRefs
  /** Undo of deleteTask: re-inserts the task and lifts the exclusion deleteTask added. */
  restoreTask(task: Task): Promise<void>;
  /** Bulk insert/update in one write batch (used by sync + automation materialisation). */
  bulkUpsertTasks(tasks: Array<Task>): Promise<void>;
  bulkDeleteTasks(ids: ID[]): Promise<void>;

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
  theme: "system",
  showWeekends: true,
  weekStartsOn: "monday",
  reminders: defaultReminderByKind(),
  notifyMinutesBefore: 60,
  canvas: { baseUrl: "https://canvas.nus.edu.sg", token: null, lastSyncAt: null, courseMap: {}, includeEvents: true },
  onboarded: false,
  ai: { enabled: false },
};
