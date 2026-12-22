// Natural-language quick add parser for a single input line.

import type { ID, ISODateTime, Module, Priority, TaskKind, Weekday } from "@/lib/types";
import { addDays, combineDateTime, isoWeekday, startOfDay, toISODate } from "@/lib/dates";

export interface QuickAddResult {
  title: string;
  moduleId: ID | null;
  kind: TaskKind;
  due: ISODateTime | null;
  allDay: boolean;
  priority: Priority;
}

const MONTH_NAMES =
  "january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec";
const WEEKDAY_NAMES =
  "monday|tuesday|tues|wednesday|weds|thursday|thurs|thur|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun";

const MONTH_NUM: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const WEEKDAY_NUM: Record<string, Weekday> = {
  mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7,
};

function monthFromName(name: string): number | null {
  return MONTH_NUM[name.slice(0, 3).toLowerCase()] ?? null;
}

function weekdayFromName(name: string): Weekday {
  return WEEKDAY_NUM[name.slice(0, 3).toLowerCase()] ?? 1;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function removeSpan(text: string, start: number, end: number, mark = ""): string {
  return `${text.slice(0, start)} ${mark} ${text.slice(end)}`;
}

// Left where a date or time was, so connector words are only stripped next to one.
const DATE_MARK = "\u0001";
const TIME_MARK = "\u0002";
const BEFORE_DATE_RE = /(?:(?:\b(?:due|by)\b|@)\s*:?\s*)*(?:\b(?:on|this)\b\s*)?\u0001/gi;
const BEFORE_TIME_RE = /(?:(?:\b(?:due|by)\b|@)\s*:?\s*)*\u0002/gi;

// ---------------- Module code ----------------

interface ModuleHit {
  module: Module;
  index: number;
  length: number;
}

function findModuleHit(text: string, modules: Module[]): ModuleHit | null {
  const lower = text.toLowerCase();
  let best: ModuleHit | null = null;

  for (const mod of modules) {
    const code = (mod.code ?? "").trim();
    if (!code) continue;
    const needle = code.toLowerCase();

    let from = 0;
    for (;;) {
      const idx = lower.indexOf(needle, from);
      if (idx === -1) break;

      const before = idx > 0 ? lower[idx - 1] : "";
      const after = idx + needle.length < lower.length ? lower[idx + needle.length] : "";
      const ok = (c: string) => c === "" || !/[a-z0-9]/.test(c);

      if (ok(before) && ok(after)) {
        if (
          !best ||
          idx < best.index ||
          (idx === best.index && code.length > best.length)
        ) {
          best = { module: mod, index: idx, length: code.length };
        }
        break;
      }
      from = idx + 1;
    }
  }
  return best;
}

function removeModuleCode(text: string, code: string): string {
  const re = new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(code)}(?![A-Za-z0-9])`, "gi");
  let out = text;
  for (let i = 0; i < 20; i++) {
    const next = out.replace(re, "$1 ");
    if (next === out) break;
    out = next;
  }
  return out;
}

// ---------------- Priority ----------------

function extractPriority(text: string): { priority: Priority; rest: string } {
  const markers: Array<{ index: number; length: number; value: Priority }> = [];

  for (const m of text.matchAll(/!([1-4])(?!\d)/g)) {
    if (m.index === undefined) continue;
    markers.push({
      index: m.index,
      length: m[0].length,
      value: Number(m[1]) as Priority,
    });
  }
  for (const m of text.matchAll(/(^|[^A-Za-z0-9])[pP]([1-4])(?![A-Za-z0-9])/g)) {
    if (m.index === undefined) continue;
    markers.push({
      index: m.index + m[1].length,
      length: 2,
      value: Number(m[2]) as Priority,
    });
  }

  markers.sort((a, b) => a.index - b.index);
  if (markers.length === 0) return { priority: 3, rest: text };

  const priority = markers[0].value;
  let rest = text;
  for (let i = markers.length - 1; i >= 0; i--) {
    const marker = markers[i];
    rest = removeSpan(rest, marker.index, marker.index + marker.length);
  }
  return { priority, rest };
}

// ---------------- Kind ----------------

const KIND_RULES: Array<{ kind: TaskKind; re: RegExp }> = [
  {
    kind: "assignment",
    re: /\b(?:assignments?|assgns?|assign|psets?)\b|\bps\d*\b|\bproblem\s+sets?\b|\bproblem-set\b/i,
  },
  { kind: "quiz", re: /\bquiz(?:zes)?\b|\bquiz\d+\b/i },
  { kind: "exam", re: /\b(?:exams?|midterms?|mid-?term|finals?)\b/i },
  { kind: "lecture", re: /\b(?:lectures?|lect|lec)\b/i },
  { kind: "tutorial", re: /\b(?:tutorials?|tut)\b/i },
  { kind: "lab", re: /\b(?:labs?|laboratory|laboratories)\b/i },
  { kind: "reading", re: /\b(?:readings?|read)\b/i },
];

function detectKind(text: string): TaskKind {
  for (const rule of KIND_RULES) {
    if (rule.re.test(text)) return rule.kind;
  }
  return "todo";
}

// ---------------- Dates ----------------

function makeDate(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

function dateInFutureOrToday(
  now: Date,
  month: number,
  day: number,
  explicitYear: number | null = null,
): Date | null {
  if (explicitYear !== null) return makeDate(explicitYear, month, day);
  const thisYear = makeDate(now.getFullYear(), month, day);
  const today = startOfDay(now);
  // "29 feb" may only exist next year.
  if (thisYear && thisYear.getTime() >= today.getTime()) return thisYear;
  return makeDate(now.getFullYear() + 1, month, day);
}

interface DateExtraction {
  rest: string;
  date: Date | null;
  tonight: boolean;
}

/** Removes an explicit date along with a weekday written next to it ("fri 15 jan"). */
function removeDate(text: string, start: number, end: number): string {
  const before = new RegExp(`\\b(?:${WEEKDAY_NAMES})\\b\\.?,?\\s*$`, "i").exec(text.slice(0, start));
  const after = new RegExp(`^\\s*,?\\s*(?:${WEEKDAY_NAMES})\\b\\.?`, "i").exec(text.slice(end));
  return removeSpan(
    text,
    start - (before?.[0].length ?? 0),
    end + (after?.[0].length ?? 0),
    DATE_MARK,
  );
}

function extractDate(rest: string, now: Date): DateExtraction {
  const text = rest;

  // "next mon"
  let m = new RegExp(`\\bnext\\s+(${WEEKDAY_NAMES})\\b\\.?`, "i").exec(text);
  if (m && m.index !== undefined) {
    const target = weekdayFromName(m[1]);
    let ahead = (target - isoWeekday(now) + 7) % 7;
    if (ahead === 0) ahead = 7;
    return {
      rest: removeSpan(text, m.index, m.index + m[0].length, DATE_MARK),
      date: addDays(startOfDay(now), ahead),
      tonight: false,
    };
  }

  // "in 3 days" / "in 2 weeks"
  m = /\bin\s+(\d{1,3})\s+(days?|weeks?)\b/i.exec(text);
  if (m && m.index !== undefined) {
    const n = Number(m[1]);
    const days = /^week/i.test(m[2]) ? n * 7 : n;
    return {
      rest: removeSpan(text, m.index, m.index + m[0].length, DATE_MARK),
      date: addDays(startOfDay(now), days),
      tonight: false,
    };
  }

  // "15 jan" / "15 jan 2359". The year is inferred from the month/day; a
  // trailing 4-digit token is left for findTime to parse as 24h HHMM.
  // Not matched when a day follows the month: "quiz 3 jan 15" means 15 Jan.
  m = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_NAMES})(?!\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?![:.]\\d|\\s*(?:am|pm)\\b))(?:,?\\s+(?=\\d{4}\\b))?\\b\\.?`,
    "i",
  ).exec(text);
  if (m && m.index !== undefined) {
    const day = Number(m[1]);
    const month = monthFromName(m[2]);
    if (month !== null) {
      const date = dateInFutureOrToday(now, month, day);
      if (date) {
        return {
          rest: removeDate(text, m.index, m.index + m[0].length),
          date,
          tonight: false,
        };
      }
    }
  }

  // "jan 15" / "jan 15 2359"
  m = new RegExp(
    `\\b(${MONTH_NAMES})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(?=\\d{4}\\b))?\\b\\.?`,
    "i",
  ).exec(text);
  if (m && m.index !== undefined) {
    const month = monthFromName(m[1]);
    const day = Number(m[2]);
    if (month !== null) {
      const date = dateInFutureOrToday(now, month, day);
      if (date) {
        return {
          rest: removeDate(text, m.index, m.index + m[0].length),
          date,
          tonight: false,
        };
      }
    }
  }

  // "15/1" / "15/1/27" / "15/1/2359". A 4-digit suffix is treated as a time
  // and left in `rest` rather than being consumed as a year.
  m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/.exec(text);
  if (m && m.index !== undefined) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const trailing = m[3];
    const explicitYear =
      trailing && trailing.length === 2 ? 2000 + Number(trailing) : null;
    const date = dateInFutureOrToday(now, month, day, explicitYear);
    if (date) {
      const removeEnd =
        m.index + m[0].length - (trailing && trailing.length === 4 ? 4 : 0);
      return {
        rest: removeDate(text, m.index, removeEnd),
        date,
        tonight: false,
      };
    }
  }

  // "today" / "tonight" / "tmr" / "tomorrow"
  m = /\b(today|tonight|tmr|tomorrow)\b\.?/i.exec(text);
  if (m && m.index !== undefined) {
    const word = m[1].toLowerCase();
    const isTomorrow = word === "tmr" || word === "tomorrow";
    return {
      rest: removeSpan(text, m.index, m.index + m[0].length, DATE_MARK),
      date: addDays(startOfDay(now), isTomorrow ? 1 : 0),
      tonight: word === "tonight",
    };
  }

  // Plain weekday ("fri", "friday"); today counts when it is the same weekday.
  m = new RegExp(`\\b(${WEEKDAY_NAMES})\\b\\.?`, "i").exec(text);
  if (m && m.index !== undefined) {
    const target = weekdayFromName(m[1]);
    const ahead = (target - isoWeekday(now) + 7) % 7;
    return {
      rest: removeSpan(text, m.index, m.index + m[0].length, DATE_MARK),
      date: addDays(startOfDay(now), ahead),
      tonight: false,
    };
  }

  return { rest: text, date: null, tonight: false };
}

// ---------------- Times ----------------

interface TimeMatch {
  index: number;
  length: number;
  time: string;
}

function normalizeTime(
  hour: number,
  minute: number,
  meridiem: string | undefined,
): string | null {
  if (minute < 0 || minute > 59) return null;
  let h = hour;
  if (meridiem) {
    if (h < 1 || h > 12) return null;
    const isPm = meridiem.toLowerCase() === "pm";
    if (isPm) {
      if (h < 12) h += 12;
    } else if (h === 12) {
      h = 0;
    }
  } else if (h < 0 || h > 23) {
    return null;
  }
  return `${String(h).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function findTime(text: string): TimeMatch | null {
  const candidates: TimeMatch[] = [];

  const collect = (re: RegExp, mapper: (m: RegExpExecArray) => string | null): void => {
    const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
    const global = new RegExp(re.source, flags);
    for (const m of text.matchAll(global)) {
      if (m.index === undefined) continue;
      const time = mapper(m);
      if (time) candidates.push({ index: m.index, length: m[0].length, time });
    }
  };

  // "23:59", "9:30pm", "9:30 pm"
  collect(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/gi, (m) =>
    normalizeTime(Number(m[1]), Number(m[2]), m[3]),
  );
  // "9.30am"
  collect(/\b(\d{1,2})\.(\d{2})\s*(am|pm)\b/gi, (m) =>
    normalizeTime(Number(m[1]), Number(m[2]), m[3]),
  );
  // "11pm", "9 am"
  collect(/\b(\d{1,2})\s*(am|pm)\b/gi, (m) =>
    normalizeTime(Number(m[1]), 0, m[2]),
  );
  // "2359"
  collect(/\b([01]\d|2[0-3])([0-5]\d)\b/g, (m) => `${m[1]}:${m[2]}`);

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (a.index !== b.index) return a.index - b.index;
    return b.length - a.length;
  });
  return candidates[0];
}

function removeTime(text: string, match: TimeMatch): string {
  let start = match.index;
  const before = text.slice(0, start);
  const atMatch = /\bat\s*$/i.exec(before);
  if (atMatch) start -= atMatch[0].length;
  return removeSpan(text, start, match.index + match.length, TIME_MARK);
}

// ---------------- Main ----------------

/**
 * Parses a quick-add line like "CS2040S PS3 due fri 2359 !2" into task fields.
 */
export function parseQuickAdd(input: string, modules: Module[], now: Date): QuickAddResult {
  let rest = (input ?? "").trim();

  // Module code
  let moduleId: ID | null = null;
  const moduleHit = findModuleHit(rest, modules);
  if (moduleHit) {
    moduleId = moduleHit.module.id;
    rest = removeModuleCode(rest, moduleHit.module.code);
  }

  // Priority marker
  const priorityResult = extractPriority(rest);
  rest = priorityResult.rest;

  // Kind (kind words remain part of the title, e.g. "PS3" / "quiz 2")
  const kind = detectKind(rest);

  // Date
  const dateResult = extractDate(rest, now);
  rest = dateResult.rest;

  // Time
  const timeMatch = findTime(rest);
  let time: string | null = null;
  if (timeMatch) {
    time = timeMatch.time;
    rest = removeTime(rest, timeMatch);
  } else if (dateResult.tonight) {
    time = "23:59";
  }

  // Connector words
  rest = rest
    .replace(BEFORE_DATE_RE, " ")
    .replace(BEFORE_TIME_RE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(?:\s*\b(?:due|by)\b\s*:?)+$/i, "");

  const title = rest.trim() || "New task";

  let due: ISODateTime | null = null;
  let allDay = false;

  if (dateResult.date) {
    const dateIso = toISODate(dateResult.date);
    if (time !== null) {
      due = combineDateTime(dateIso, time);
      allDay = false;
    } else {
      due = combineDateTime(dateIso, "23:59");
      allDay = true;
    }
  } else if (time !== null) {
    due = combineDateTime(toISODate(now), time);
    allDay = false;
  }

  return {
    title,
    moduleId,
    kind,
    due,
    allDay,
    priority: priorityResult.priority,
  };
}
