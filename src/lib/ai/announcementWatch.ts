// Pure client helpers for the AI Canvas announcement watcher: filter which
// announcements are worth analysing, build task context and reviewable
// suggestions, and keep the seen-id list and suggestion inbox bounded.

import type { AnnouncementChange, AnnouncementTaskContext } from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import { resolveDateRef, toAiSemesterContext } from "@/lib/ai/dateRef";
import { safeHttpUrl } from "@/lib/ai/validate";
import type { NewTask } from "@/data/contract";
import type {
  AnnouncementSuggestion,
  CanvasAnnouncementDTO,
  ID,
  ISODateTime,
  Priority,
  Semester,
  Task,
} from "@/lib/types";

/** Words that usually accompany a date/deadline change in a Canvas announcement. */
export const ANNOUNCEMENT_CUE_RE =
  /\b(due|deadline|extend\w*|postpon\w*|resched\w*|delay\w*|moved?|shift\w*|quiz|exam|midterm|test|assessment|submission|submit|week\s*\d{1,2}|recess|reading\s+week)\b/i;

const MONTH_RE = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
// "3 Feb", "Feb 3", "03/02", "3/2/2027", a weekday name or "tomorrow".
const ANNOUNCEMENT_DATE_RES: RegExp[] = [
  new RegExp(`\\b\\d{1,2}\\s+${MONTH_RE}\\b`, "i"),
  new RegExp(`\\b${MONTH_RE}\\.?\\s+\\d{1,2}\\b`, "i"),
  /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/,
  /\b(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/i,
  /\btomorrow\b/i,
];

const FIRST_RUN_STALE_MS = 7 * 24 * 60 * 60 * 1000;

/** True when the announcement text might state a date or deadline change. */
export function mightChangeDates(a: CanvasAnnouncementDTO): boolean {
  const text = `${a.title}\n${a.message}`;
  if (ANNOUNCEMENT_CUE_RE.test(text)) return true;
  return ANNOUNCEMENT_DATE_RES.some((re) => re.test(text));
}

function postedMs(a: CanvasAnnouncementDTO): number {
  const ms = Date.parse(a.postedAt);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

/**
 * Picks which unseen announcements to send for analysis now and which ids can
 * be marked as seen. On the first run (seen undefined) announcements older
 * than 7 days are marked seen without analysis. When more than
 * AI_LIMITS.announcementsPerSync qualify, only the newest are analysed; older
 * leftovers stay unmarked for the next sync.
 */
export function pickAnnouncements(
  all: CanvasAnnouncementDTO[],
  seen: number[] | undefined,
  now: Date,
): { toAnalyse: CanvasAnnouncementDTO[]; markSeen: number[] } {
  const firstRun = seen === undefined;
  const seenSet = new Set(seen ?? []);
  const fresh = all.filter((a) => !seenSet.has(a.id));

  const eligible: CanvasAnnouncementDTO[] = [];
  const autoMark = new Set<number>();

  for (const a of fresh) {
    const stale =
      firstRun &&
      Number.isFinite(postedMs(a)) &&
      now.getTime() - postedMs(a) > FIRST_RUN_STALE_MS;
    if (stale || !mightChangeDates(a)) {
      autoMark.add(a.id);
      continue;
    }
    eligible.push(a);
  }

  const toAnalyse = [...eligible]
    .sort((a, b) => postedMs(b) - postedMs(a))
    .slice(0, AI_LIMITS.announcementsPerSync);
  const selectedIds = new Set(toAnalyse.map((a) => a.id));

  const markSeen: number[] = [];
  const marked = new Set<number>();
  for (const a of fresh) {
    if (!autoMark.has(a.id) && !selectedIds.has(a.id)) continue;
    if (marked.has(a.id)) continue;
    marked.add(a.id);
    markSeen.push(a.id);
  }

  return { toAnalyse, markSeen };
}

function dueMs(due: ISODateTime | null): number | null {
  if (due === null) return null;
  const ms = Date.parse(due);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Open task context for an announcement: the module's unfinished tasks (or
 * every module's when moduleId is null), sorted by due with undated tasks
 * last, capped at AI_LIMITS.announcementMaxTasks.
 */
export function taskContextFor(
  tasks: Task[],
  moduleId: string | null,
): AnnouncementTaskContext[] {
  return tasks
    .filter((t) => t.status !== "done" && (moduleId === null || t.moduleId === moduleId))
    .map((task, index) => ({ task, index }))
    .sort((a, b) => {
      const ta = dueMs(a.task.due);
      const tb = dueMs(b.task.due);
      if (ta === null && tb === null) return a.index - b.index;
      if (ta === null) return 1;
      if (tb === null) return -1;
      if (ta !== tb) return ta - tb;
      return a.index - b.index;
    })
    .slice(0, AI_LIMITS.announcementMaxTasks)
    .map(({ task }) => ({
      id: task.id,
      title: task.title,
      kind: task.kind,
      due: task.due,
    }));
}

export interface AnnouncementSuggestionContext {
  announcement: CanvasAnnouncementDTO;
  moduleId: string | null;
  tasks: Task[];
  semester: Semester | null;
  now: Date;
}

function sameMinute(a: ISODateTime | null, b: ISODateTime): boolean {
  if (a === null) return false;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false;
  return Math.floor(ta / 60000) === Math.floor(tb / 60000);
}

/**
 * Turns the model's AnnouncementChanges into resolved suggestions. Unresolvable
 * dates, updates whose task is missing, and updates that leave the due date
 * unchanged are dropped. Ids use the change's original index.
 */
export function buildSuggestions(
  changes: AnnouncementChange[],
  ctx: AnnouncementSuggestionContext,
): AnnouncementSuggestion[] {
  const aiSemester = ctx.semester ? toAiSemesterContext(ctx.semester) : null;
  const createdAt = ctx.now.toISOString();
  const posted = new Date(ctx.announcement.postedAt);
  const dateAnchor = Number.isNaN(posted.getTime()) ? ctx.now : posted;
  const htmlUrl = safeHttpUrl(ctx.announcement.htmlUrl);
  const suggestions: AnnouncementSuggestion[] = [];

  changes.forEach((change, index) => {
    const ref = change.type === "update" ? change.newDate : change.date;
    const { due, allDay } = resolveDateRef(aiSemester, ref, dateAnchor);
    if (due === null) return;

    const base = {
      id: `${ctx.announcement.id}:${index}`,
      announcementId: ctx.announcement.id,
      announcementTitle: ctx.announcement.title,
      htmlUrl,
      moduleId: ctx.moduleId,
      quote: change.quote,
      createdAt,
    };

    if (change.type === "update") {
      const task = ctx.tasks.find((t) => t.id === change.taskId);
      if (!task) return;
      if (sameMinute(task.due, due)) return;
      suggestions.push({
        ...base,
        type: "update",
        taskId: task.id,
        taskTitle: task.title,
        oldDue: task.due,
        newDue: due,
        allDay,
        reason: change.reason,
      });
    } else {
      suggestions.push({
        ...base,
        type: "create",
        title: change.title,
        kind: change.kind,
        due,
        allDay,
      });
    }
  });

  return suggestions;
}

/** Appends newly processed ids, keeping unique order and the last seenAnnouncementsMax. */
export function appendSeen(seen: number[] | undefined, ids: number[]): number[] {
  const result: number[] = [];
  const present = new Set<number>();
  for (const id of [...(seen ?? []), ...ids]) {
    if (present.has(id)) continue;
    present.add(id);
    result.push(id);
  }
  return result.slice(-AI_LIMITS.seenAnnouncementsMax);
}

/**
 * Merges new suggestions into the inbox, skipping ids already present. A new
 * pending update replaces an existing pending update for the same task, and
 * only the last AI_LIMITS.inboxMax entries are kept.
 */
export function mergeInbox(
  inbox: AnnouncementSuggestion[] | undefined,
  added: AnnouncementSuggestion[],
): AnnouncementSuggestion[] {
  let result = [...(inbox ?? [])];
  const present = new Set(result.map((s) => s.id));

  for (const suggestion of added) {
    if (present.has(suggestion.id)) continue;
    if (suggestion.type === "update") {
      result = result.filter(
        (s) => !(s.type === "update" && s.taskId === suggestion.taskId),
      );
    }
    result.push(suggestion);
    present.add(suggestion.id);
  }

  return result.slice(-AI_LIMITS.inboxMax);
}

type CreateSuggestion = Extract<AnnouncementSuggestion, { type: "create" }>;

const DEFAULT_PRIORITY: Priority = 2;

/** Converts an accepted "create" suggestion into the data layer's NewTask input. */
export function suggestionToNewTask(s: CreateSuggestion, semesterId: ID): NewTask {
  return {
    semesterId,
    moduleId: s.moduleId,
    title: s.title,
    notes: `From Canvas announcement "${s.announcementTitle}": "${s.quote}"`,
    kind: s.kind,
    status: "todo",
    priority: DEFAULT_PRIORITY,
    due: s.due,
    allDay: s.allDay,
    start: null,
    focusDate: null,
    subtasks: [],
    source: "manual",
    sourceRef: `ai:announcement:${s.id}`,
    completedAt: null,
  };
}
