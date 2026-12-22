// Pure NUSMods parsing: share URLs and API v2 module payloads.

import { getAcademicWeek } from "@/lib/academic";
import { addDays, isoWeekday, parseISODate, toISODate } from "@/lib/dates";
import type {
  AutomationRule,
  ClassSlot,
  HHmm,
  ISODate,
  LessonType,
  NusmodsLessonDTO,
  NusmodsModuleDTO,
  Semester,
  TaskKind,
  Weekday,
} from "@/lib/types";

/** Lesson type abbreviations used in NUSMods share links. */
export const ABBR_TO_LESSON_TYPE: Record<string, LessonType> = {
  LEC: "Lecture",
  DLEC: "Lecture",
  PLEC: "Lecture",
  TUT: "Tutorial",
  TUT2: "Tutorial",
  TUT3: "Tutorial",
  PTUT: "Tutorial",
  LAB: "Lab",
  PLAB: "Lab",
  REC: "Recitation",
  SEC: "Sectional Teaching",
  SEM: "Seminar",
  WS: "Workshop",
};

const LESSON_TYPE_BY_LOWER: Record<string, LessonType> = {
  lecture: "Lecture",
  tutorial: "Tutorial",
  laboratory: "Lab",
  lab: "Lab",
  recitation: "Recitation",
  "sectional teaching": "Sectional Teaching",
  seminar: "Seminar",
  "seminar-style module class": "Seminar",
  workshop: "Workshop",
  other: "Other",
};

/** NUSMods full lesson type names (lower case) to share link abbreviations. */
const ABBR_BY_NAME: Record<string, string> = {
  "design lecture": "DLEC",
  laboratory: "LAB",
  lecture: "LEC",
  "packaged laboratory": "PLAB",
  "packaged lecture": "PLEC",
  "packaged tutorial": "PTUT",
  recitation: "REC",
  "sectional teaching": "SEC",
  "seminar-style module class": "SEM",
  tutorial: "TUT",
  "tutorial type 2": "TUT2",
  "tutorial type 3": "TUT3",
  workshop: "WS",
};

function toAbbr(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  if (upper in ABBR_TO_LESSON_TYPE) return upper;
  return ABBR_BY_NAME[raw.trim().toLowerCase()] ?? null;
}

function resolveLessonType(raw: unknown): LessonType | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const full = LESSON_TYPE_BY_LOWER[trimmed.toLowerCase()];
  if (full) return full;
  const abbr = toAbbr(trimmed);
  return abbr ? ABBR_TO_LESSON_TYPE[abbr] : null;
}

function toLessonType(raw: unknown): LessonType {
  return resolveLessonType(raw) ?? "Other";
}

const SEMESTER_PATH_TO_NO: Record<string, number> = {
  "sem-1": 1,
  "sem-2": 2,
  "st-i": 3,
  "st-ii": 4,
};

export interface ParsedNusmodsShareUrl {
  semester: number;
  /** Module code -> lesson type abbreviation -> class number, or a "(...)" value. */
  selections: Record<string, Record<string, string>>;
}

/**
 * Parses a NUSMods timetable share URL such as
 * `https://nusmods.com/timetable/sem-2/share?CS2040S=LEC:1,TUT:05&ES2660=SEC:G04`.
 * Accepts both `,` and `;` separators. Bracketed values (lesson indexes or
 * details) are kept as they are for `mapNusmodsModule` to resolve.
 * Parameters whose value has no `:` (e.g. `hidden=`, `ta=`) are ignored.
 */
export function parseNusmodsShareUrl(url: string): ParsedNusmodsShareUrl | null {
  const raw = (url ?? "").trim();
  if (!raw) return null;

  let parsed: URL;
  try {
    parsed = new URL(raw, "https://nusmods.com");
  } catch {
    return null;
  }

  const segments = parsed.pathname
    .split("/")
    .filter(Boolean)
    .map((s) => s.toLowerCase());
  const timetableIdx = segments.indexOf("timetable");
  if (timetableIdx === -1 || timetableIdx + 1 >= segments.length) return null;

  const semester = SEMESTER_PATH_TO_NO[segments[timetableIdx + 1]];
  if (!semester) return null;

  const selections: Record<string, Record<string, string>> = {};

  parsed.searchParams.forEach((value, rawKey) => {
    const code = rawKey.trim().toUpperCase();
    if (!code) return;

    const moduleSelection: Record<string, string> = {};
    // Separators inside brackets belong to the value.
    for (const part of value.split(/[,;](?![^()]*\))/)) {
      const piece = part.trim();
      if (!piece) continue;
      const colon = piece.indexOf(":");
      if (colon <= 0) continue;

      const abbr = piece.slice(0, colon).trim().toUpperCase();
      let classNo = piece.slice(colon + 1).trim();
      const bracketed = classNo.startsWith("(") && classNo.endsWith(")");
      if (!bracketed) classNo = classNo.replace(/[()]/g, "").trim();
      if (!classNo || classNo === "()") continue;

      if (!(abbr in ABBR_TO_LESSON_TYPE)) continue;
      if (!(abbr in moduleSelection)) {
        moduleSelection[abbr] = classNo;
      }
    }

    if (Object.keys(moduleSelection).length > 0) {
      selections[code] = { ...(selections[code] ?? {}), ...moduleSelection };
    }
  });

  return { semester, selections };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function formatHHmm(raw: unknown): HHmm | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const s = String(raw).trim();

  const colonMatch = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (colonMatch) {
    const h = Number(colonMatch[1]);
    const m = Number(colonMatch[2]);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  if (/^\d{3,4}$/.test(s)) {
    const padded = s.padStart(4, "0");
    const h = Number(padded.slice(0, 2));
    const m = Number(padded.slice(2, 4));
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return `${padded.slice(0, 2)}:${padded.slice(2, 4)}`;
  }
  return null;
}

const DAY_BY_NAME: Record<string, Weekday> = {
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
  sunday: 7,
  sun: 7,
};

function toWeekday(raw: unknown): Weekday | null {
  if (typeof raw !== "string") return null;
  return DAY_BY_NAME[raw.trim().toLowerCase()] ?? null;
}

const ALL_WEEKS = Array.from({ length: 13 }, (_, i) => i + 1);

function toWeekNumbers(values: unknown[]): number[] {
  const weeks = new Set<number>();
  for (const value of values) {
    const n =
      typeof value === "number"
        ? value
        : typeof value === "string" && value.trim() !== ""
          ? Number(value)
          : NaN;
    if (Number.isInteger(n) && n >= 1) weeks.add(n);
  }
  return Array.from(weeks).sort((a, b) => a - b);
}

/** Class dates for a `{ start, end, weekInterval?, weeks? }` range; [] if malformed. */
function rangeDates(raw: unknown, day: Weekday): ISODate[] {
  const range = asRecord(raw);
  if (!range || typeof range.start !== "string" || typeof range.end !== "string") return [];
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(range.start) || !iso.test(range.end)) return [];

  const start = parseISODate(range.start);
  const first = addDays(start, (day - isoWeekday(start) + 7) % 7);
  const offsets = Array.isArray(range.weeks) ? toWeekNumbers(range.weeks).map((w) => w - 1) : [];
  if (offsets.length === 0) {
    const step = Math.max(1, Math.floor(toNumberOrNull(range.weekInterval) ?? 1));
    // A year is plenty; guards against a nonsense end date.
    for (let week = 0; week < 53 && toISODate(addDays(first, week * 7)) <= range.end; week += step) {
      offsets.push(week);
    }
  }
  return offsets.map((week) => toISODate(addDays(first, week * 7)));
}

/** Teaching weeks a lesson runs in `sem`. */
export function lessonWeeks(lesson: NusmodsLessonDTO, sem: Semester): number[] {
  if (!lesson.dates) return lesson.weeks;
  const weeks = new Set<number>();
  for (const date of lesson.dates) {
    const academic = getAcademicWeek(sem, parseISODate(date));
    if (academic.kind === "teaching") weeks.add(academic.week);
  }
  return Array.from(weeks).sort((a, b) => a - b);
}

/** Pairs re-imported lessons with the class slots they replace, so those keep their id. */
export function matchSlots(
  previous: ClassSlot[],
  lessons: NusmodsLessonDTO[],
): {
  matched: Array<{ slot: ClassSlot; lesson: NusmodsLessonDTO }>;
  added: NusmodsLessonDTO[];
  removed: ClassSlot[];
} {
  const left = [...previous];
  const matched: Array<{ slot: ClassSlot; lesson: NusmodsLessonDTO }> = [];
  const added: NusmodsLessonDTO[] = [];
  for (const lesson of lessons) {
    const same = left.filter(
      (slot) =>
        slot.lessonType === lesson.lessonType &&
        slot.classNo === lesson.classNo &&
        slot.day === lesson.day &&
        slot.start === lesson.start,
    );
    const slot = same.find((s) => s.end === lesson.end && s.venue === lesson.venue) ?? same[0];
    if (!slot) {
      added.push(lesson);
      continue;
    }
    left.splice(left.indexOf(slot), 1);
    matched.push({ slot, lesson });
  }
  return { matched, added, removed: left };
}

/**
 * True when an existing rule already does the job of the default rule of `kind`
 * due on `day` for this slot, so a re-import must not add another.
 */
export function slotHasRule(
  rules: AutomationRule[],
  slot: ClassSlot,
  kind: TaskKind,
  day: Weekday,
): boolean {
  return rules.some(
    (rule) =>
      rule.classSlotId === slot.id ||
      (rule.semesterId === slot.semesterId &&
        rule.moduleId === slot.moduleId &&
        rule.kind === kind &&
        // Lecture rules can cover several slots; rules without a slot cover the module.
        (rule.classSlotId == null || (kind === "lecture" && rule.days.includes(day)))),
  );
}

function classNoMatches(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" && typeof a !== "number") return false;
  if (typeof b !== "string" && typeof b !== "number") return false;
  const sa = String(a).trim();
  const sb = String(b).trim();
  if (!sa || !sb) return false;
  if (sa.toLowerCase() === sb.toLowerCase()) return true;
  if (/^\d+$/.test(sa) && /^\d+$/.test(sb)) return Number(sa) === Number(sb);
  return false;
}

/**
 * Maps a NUSMods API v2 module JSON payload to our DTO, keeping only the
 * timetable entries matching the selection per lesson type: a class number, or
 * "(...)" holding timetable indexes or `classNo|day|start|...` details.
 */
export function mapNusmodsModule(
  json: unknown,
  semester: number,
  selection: Record<string, string>,
): NusmodsModuleDTO {
  const root = asRecord(json);
  if (!root) return { code: "", title: "", credits: null, lessons: [] };

  const code = typeof root.moduleCode === "string" ? root.moduleCode.trim() : "";
  const title = typeof root.title === "string" ? root.title.trim() : "";
  const credits = toNumberOrNull(root.moduleCredit);

  const desired = new Map<string, string>();
  for (const [key, value] of Object.entries(selection ?? {})) {
    if (typeof value !== "string") continue;
    const type = toAbbr(key) ?? resolveLessonType(key);
    if (!type) continue;
    desired.set(type, value);
  }

  const semesterData = Array.isArray(root.semesterData) ? root.semesterData : [];
  let timetable: unknown[] = [];
  for (const rawSem of semesterData) {
    const sem = asRecord(rawSem);
    if (!sem) continue;
    if (Number(sem.semester) === semester) {
      timetable = Array.isArray(sem.timetable) ? sem.timetable : [];
      break;
    }
  }

  const lessons: NusmodsLessonDTO[] = [];
  for (const [index, rawEntry] of timetable.entries()) {
    const entry = asRecord(rawEntry);
    if (!entry) continue;

    const lessonType = toLessonType(entry.lessonType);
    const selected = desired.get(toAbbr(entry.lessonType) ?? "") ?? desired.get(lessonType);
    if (selected === undefined) continue;

    const day = toWeekday(entry.day);
    if (day === null) continue;
    const start = formatHHmm(entry.startTime);
    const end = formatHHmm(entry.endTime);
    if (!start || !end) continue;

    const bracketed = /^\((.*)\)$/.exec(selected);
    const wanted = bracketed
      ? bracketed[1].split(",").some((item) => {
          const [first, onDay, at] = item.trim().split("|");
          if (at === undefined && /^\d+$/.test(first)) return Number(first) === index;
          return (
            classNoMatches(entry.classNo, first) &&
            (onDay === undefined || toWeekday(onDay) === day) &&
            (at === undefined || formatHHmm(at) === start)
          );
        })
      : classNoMatches(entry.classNo, selected);
    if (!wanted) continue;

    const classNo =
      typeof entry.classNo === "string" || typeof entry.classNo === "number"
        ? String(entry.classNo).trim()
        : "";

    const dates = rangeDates(entry.weeks, day);
    lessons.push({
      moduleCode: code,
      lessonType,
      classNo,
      day,
      start,
      end,
      venue: typeof entry.venue === "string" ? entry.venue : "",
      weeks: Array.isArray(entry.weeks) ? toWeekNumbers(entry.weeks) : [...ALL_WEEKS],
      ...(dates.length > 0 ? { dates } : {}),
    });
  }

  return { code, title, credits, lessons };
}
