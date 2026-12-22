// Shared domain model for Semesterly (school module manager).
// This file is the contract between the data layer, domain logic, API routes and UI.
// Do not change shapes without updating every consumer.

export type ID = string;
/** ISO date, e.g. "2027-01-11" (local calendar date, no time). */
export type ISODate = string;
/** ISO datetime with offset or Z, e.g. "2027-01-15T23:59:00+08:00". */
export type ISODateTime = string;
/** 24h local time "HH:mm". */
export type HHmm = string;
/** 1 = Monday ... 7 = Sunday (ISO weekday). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** Preferred first day of the week in calendar views. */
export type WeekStart = "monday" | "sunday";

export type School = "NUS" | "NTU" | "SMU" | "Other";

export interface Semester {
  id: ID;
  name: string; // e.g. "AY26/27 Sem 2"
  school: School;
  /** Monday of teaching week 1. */
  startDate: ISODate;
  /** Number of teaching weeks (NUS/NTU/SMU: 13). */
  teachingWeeks: number;
  /** Recess week is inserted after this teaching week (NUS: 6, NTU: 7, SMU: 7). 0 = none. */
  recessAfterWeek: number;
  /** Reading week after the last teaching week. */
  hasReadingWeek: boolean;
  /** Exam period length in weeks after reading week. */
  examWeeks: number;
  /** NUSMods academic year "2026-2027" and semester number 1|2|3|4 (3/4 = special terms). */
  acadYear?: string;
  semesterNo?: 1 | 2 | 3 | 4;
  createdAt: ISODateTime;
}

/** Palette tokens; UI maps them to colours. */
export type ModuleColor =
  | "red" | "orange" | "amber" | "green" | "teal" | "blue" | "indigo" | "violet" | "pink" | "slate";

export interface Module {
  id: ID;
  semesterId: ID;
  code: string; // "CS2040S"
  name: string; // "Data Structures and Algorithms"
  color: ModuleColor;
  emoji?: string;
  /** Modular credits / units. */
  credits?: number;
  canvasCourseId?: number;
  archived: boolean;
  createdAt: ISODateTime;
}

export type TaskKind =
  | "assignment"
  | "quiz"
  | "exam"
  | "lecture" // e.g. "watch lecture recording"
  | "tutorial" // e.g. "prepare tutorial"
  | "lab"
  | "reading"
  | "todo"
  | "event"; // important date, not really "doable"

/** All task kinds in canonical order. */
export const TASK_KINDS: TaskKind[] = [
  "assignment",
  "quiz",
  "exam",
  "lecture",
  "tutorial",
  "lab",
  "reading",
  "todo",
  "event",
];

/** Per task-type default reminders. offsets = minutes before due, max 3, each > 0, unique, sorted descending. */
export interface TypeReminderSetting {
  enabled: boolean;
  offsets: number[];
}
export type ReminderByKind = Record<TaskKind, TypeReminderSetting>;
export type TaskReminderItem =
  | { type: "before"; minutes: number } // minutes before due (or before start for events)
  | { type: "at"; at: ISODateTime }; // fixed date/time
export interface TaskReminder {
  /** default = follow the task type's settings; off = never; custom = use items (max 3) */
  mode: "default" | "off" | "custom";
  items: TaskReminderItem[];
}
export const MAX_REMINDERS = 3;

export type TaskStatus = "todo" | "doing" | "done";
/** 1 = highest .. 4 = lowest */
export type Priority = 1 | 2 | 3 | 4;
export type TaskSource = "manual" | "automation" | "canvas" | "nusmods";

export interface Subtask {
  id: ID;
  title: string;
  done: boolean;
}

/** Task fields that Canvas sync and automations write, and that the user can also edit. */
export const SYNCED_TASK_FIELDS = ["title", "due", "kind", "priority", "moduleId"] as const;
export type SyncedTaskField = (typeof SYNCED_TASK_FIELDS)[number];

export interface Task {
  id: ID;
  semesterId: ID;
  moduleId: ID | null;
  title: string;
  notes: string;
  kind: TaskKind;
  status: TaskStatus;
  priority: Priority;
  /** Due date/time. null = no deadline. */
  due: ISODateTime | null;
  /** true when due only has a date (stored as T23:59 local). */
  allDay: boolean;
  /** Optional start (for events/exams with a range). */
  start?: ISODateTime | null;
  /** Local date the user pinned this to "Today's focus". Pin is active only when equal to today. */
  focusDate?: ISODate | null;
  /** Per-task reminder override. Absent or null = follow the task type's default reminders. */
  reminder?: TaskReminder | null;
  subtasks: Subtask[];
  source: TaskSource;
  /** Stable key from the source, used for idempotent sync. e.g. "canvas:assignment:123", "rule:<ruleId>:w3:d1". */
  sourceRef?: string | null;
  /**
   * Fields the user changed by hand on a canvas/automation task. Sync and
   * automations must leave these alone. "due" also covers `start` and `allDay`.
   */
  userEdited?: SyncedTaskField[];
  /**
   * Canvas items the user linked to this task (e.g. "canvas:assignment:123").
   * Linking fills in details the task was missing. After that, sync recognises
   * the refs but never changes the task, except that a submitted assignment
   * marks it done. `source` and `sourceRef` stay as they were.
   */
  canvasRefs?: string[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  completedAt?: ISODateTime | null;
}

/** A new Canvas item waiting for the user to add, link or dismiss it. */
export interface CanvasPendingItem {
  /** idFromSourceRef(ref), also the id of the task it becomes. */
  id: ID;
  /** "canvas:assignment:<id>" or "canvas:event:<id>". */
  ref: string;
  courseId: number | null;
  semesterId: ID;
  moduleId: ID | null;
  title: string;
  notes: string;
  kind: TaskKind;
  priority: Priority;
  due: ISODateTime | null;
  allDay: boolean;
  start?: ISODateTime | null;
  /** Already submitted in Canvas: added as done. */
  submitted: boolean;
  /** Fields the user changed during review; sync leaves these alone. */
  userEdited?: SyncedTaskField[];
  /** Last AI check. `key` identifies what was compared; taskId null = nothing similar. */
  similar?: { key: string; taskId: ID | null };
  /** AI summary of `notes`, used as the task's notes. `key` identifies the text it was made from. */
  summary?: { key: string; text: string };
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** A free-form note attached to a module. kind "pad" is the module's single notepad. */
export interface Note {
  id: ID;
  semesterId: ID;
  moduleId: ID;
  kind: "pad" | "note"; // "pad" = the module's single always-visible notepad
  title: string; // "" for pads
  body: string; // markdown source
  week: number | null; // teaching week, optional
  taskIds: ID[]; // linked tasks; may contain ids of deleted tasks, UI filters them
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type LessonType =
  | "Lecture" | "Tutorial" | "Lab" | "Recitation" | "Sectional Teaching" | "Seminar" | "Workshop" | "Other";

/** All lesson types in canonical order. */
export const LESSON_TYPES: readonly LessonType[] = [
  "Lecture",
  "Tutorial",
  "Lab",
  "Recitation",
  "Sectional Teaching",
  "Seminar",
  "Workshop",
  "Other",
];

/** A weekly class from the timetable (shown on the calendar, not a task). */
export interface ClassSlot {
  id: ID;
  semesterId: ID;
  moduleId: ID;
  lessonType: LessonType;
  classNo: string;
  day: Weekday;
  start: HHmm;
  end: HHmm;
  venue: string;
  /** Teaching weeks (1..teachingWeeks) this class runs. */
  weeks: number[];
  source: "manual" | "nusmods";
  createdAt: ISODateTime;
}

/**
 * Automation: a recurring rule that generates tasks for each matching teaching week.
 * e.g. "Every Mon, weeks 1-13: 'Watch CS2040S Lecture {week}' due Sun 23:59".
 */
export interface AutomationRule {
  id: ID;
  semesterId: ID;
  moduleId: ID | null;
  enabled: boolean;
  /** Title template. Tokens: {module} {code} {week} {date} {n} ({n} = occurrence counter starting 1). */
  titleTemplate: string;
  kind: TaskKind;
  priority: Priority;
  notes: string;
  /** Teaching weeks to generate for (1..teachingWeeks). Recess/reading weeks are never included. */
  weeks: number[];
  /** Weekday(s) of the week the task is due. One task per (week, day). */
  days: Weekday[];
  /** Due time on that day. */
  dueTime: HHmm;
  /** Optional: rule was created from a timetable slot. */
  classSlotId?: ID | null;
  /** Occurrence keys ("w3:d1") the user deleted; never regenerate them. */
  excludedKeys: string[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CanvasSettings {
  baseUrl: string; // "https://canvas.nus.edu.sg"
  token: string | null;
  lastSyncAt?: ISODateTime | null;
  /** Canvas course id -> module id (user overrides). */
  courseMap?: Record<string, ID>;
  /** Also import Canvas calendar events (not just assignments). */
  includeEvents?: boolean;
  /** sourceRefs of Canvas tasks the user deleted; sync never recreates them. */
  excludedRefs?: string[];
  /** AI announcement watcher: announcement ids already processed (newest last, max 300). */
  seenAnnouncementIds?: number[];
  /** AI announcement watcher: pending suggestions shown on Today (max 30). */
  announcementInbox?: AnnouncementSuggestion[];
}

interface AnnouncementSuggestionBase {
  /** Stable id: `${announcementId}:${index}`. */
  id: string;
  announcementId: number;
  announcementTitle: string;
  /** Canvas link to the announcement. */
  htmlUrl: string;
  moduleId: ID | null;
  /** Sentence from the announcement that supports the change. */
  quote: string;
  createdAt: ISODateTime;
}

/** A date change or new task suggested from a Canvas announcement. Dates are already resolved. */
export type AnnouncementSuggestion =
  | (AnnouncementSuggestionBase & {
      type: "update";
      taskId: ID;
      taskTitle: string;
      oldDue: ISODateTime | null;
      newDue: ISODateTime;
      allDay: boolean;
      reason: string;
    })
  | (AnnouncementSuggestionBase & {
      type: "create";
      title: string;
      kind: TaskKind;
      due: ISODateTime;
      allDay: boolean;
    });

/** "live" styles Markdown while editing; "plain" shows the raw text. */
export type NoteEditingMode = "live" | "plain";

export type NoteHeadingFont = "mono" | "sans";

export interface UserSettings {
  activeSemesterId: ID | null;
  /** Show weekends in week view. */
  showWeekends: boolean;
  /** First day of the week in calendar views. */
  weekStartsOn: WeekStart;
  /** Per task-type default reminders. */
  reminders: ReminderByKind;
  /** @deprecated legacy, read only for migration */
  notifyMinutesBefore: number;
  canvas: CanvasSettings;
  onboarded: boolean;
  /** Start a new titled note with its title as a Markdown heading. */
  noteTitleHeading: boolean;
  noteEditingMode: NoteEditingMode;
  noteHeadingFont: NoteHeadingFont;
  /** AI assist (SoCLaaS). Off by default; enabling it is the user's consent to send text to the gateway. */
  ai: AiSettings;
}

export interface AiSettings {
  enabled: boolean;
}

// ---------- Normalised integration payloads (server -> client) ----------

export interface CanvasCourseDTO {
  id: number;
  name: string;
  courseCode: string;
  /** Module code parsed from course code/name, e.g. "CS2040S"; null if not found. */
  moduleCode: string | null;
}

export interface CanvasAssignmentDTO {
  id: number;
  courseId: number;
  name: string;
  description: string; // plain text, trimmed (HTML stripped)
  dueAt: ISODateTime | null;
  pointsPossible: number | null;
  htmlUrl: string;
  submitted: boolean;
  /** "quiz" | "assignment" | "discussion" based on submission_types */
  kind: "assignment" | "quiz" | "discussion";
}

export interface CanvasEventDTO {
  id: string;
  courseId: number | null;
  title: string;
  startAt: ISODateTime;
  endAt: ISODateTime | null;
  allDay: boolean;
  htmlUrl: string;
}

export interface CanvasAnnouncementDTO {
  id: number;
  courseId: number;
  title: string;
  /** Plain text (HTML stripped), trimmed. */
  message: string;
  postedAt: ISODateTime;
  htmlUrl: string;
}

export interface CanvasSyncResponse {
  courses: CanvasCourseDTO[];
  assignments: CanvasAssignmentDTO[];
  events: CanvasEventDTO[];
  /** Only when the request asked for announcements (AI watcher on). */
  announcements?: CanvasAnnouncementDTO[];
  fetchedAt: ISODateTime;
}

export interface NusmodsLessonDTO {
  moduleCode: string;
  lessonType: LessonType;
  classNo: string;
  day: Weekday;
  start: HHmm;
  end: HHmm;
  venue: string;
  weeks: number[];
  /** Class dates, when NUSMods gives a date range instead of week numbers. */
  dates?: ISODate[];
}

export interface NusmodsModuleDTO {
  code: string;
  title: string;
  credits: number | null;
  lessons: NusmodsLessonDTO[]; // only the lessons selected in the share link
}

export interface NusmodsImportResponse {
  acadYear: string;
  semester: number;
  modules: NusmodsModuleDTO[];
  errors: string[];
}
