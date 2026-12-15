// Pure NUSMods parsing: share URLs and API v2 module payloads.

import type {
  HHmm,
  LessonType,
  NusmodsLessonDTO,
  NusmodsModuleDTO,
  Weekday,
} from "@/lib/types";

/** Lesson type abbreviations used in NUSMods share links. */
export const ABBR_TO_LESSON_TYPE: Record<string, LessonType> = {
  LEC: "Lecture",
  DLEC: "Lecture",
  PLEC: "Lecture",
  TUT: "Tutorial",
  TUT2: "Tutorial",
  PTUT: "Tutorial",
  LAB: "Laboratory",
  REC: "Recitation",
  SEC: "Sectional Teaching",
  SEM: "Seminar-Style Module Class",
  WS: "Workshop",
};

const LESSON_TYPE_BY_LOWER: Record<string, LessonType> = {
  lecture: "Lecture",
  tutorial: "Tutorial",
  laboratory: "Laboratory",
  lab: "Laboratory",
  recitation: "Recitation",
  "sectional teaching": "Sectional Teaching",
  "seminar-style module class": "Seminar-Style Module Class",
  workshop: "Workshop",
  other: "Other",
};

function resolveLessonType(raw: unknown): LessonType | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const full = LESSON_TYPE_BY_LOWER[trimmed.toLowerCase()];
  if (full) return full;
  return ABBR_TO_LESSON_TYPE[trimmed.toUpperCase()] ?? null;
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
  selections: Record<string, Record<string, string>>;
}

/**
 * Parses a NUSMods timetable share URL such as
 * `https://nusmods.com/timetable/sem-2/share?CS2040S=LEC:1,TUT:05&ES2660=SEC:G04`.
 * Accepts both `,` and `;` separators and strips `(...)` around class numbers.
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
    for (const part of value.split(/[,;]/)) {
      const piece = part.trim();
      if (!piece) continue;
      const colon = piece.indexOf(":");
      if (colon <= 0) continue;

      const abbr = piece.slice(0, colon).trim().toUpperCase();
      const classNo = piece
        .slice(colon + 1)
        .replace(/[()]/g, "")
        .trim();
      if (!abbr || !classNo) continue;

      const lessonType = ABBR_TO_LESSON_TYPE[abbr];
      if (!lessonType) continue;
      if (!(lessonType in moduleSelection)) {
        moduleSelection[lessonType] = classNo;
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

function toWeeks(raw: unknown): number[] {
  if (!Array.isArray(raw)) {
    // Date-range objects (or missing weeks) default to all 13 teaching weeks.
    return Array.from({ length: 13 }, (_, i) => i + 1);
  }
  const weeks = new Set<number>();
  for (const value of raw) {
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
 * timetable entries matching the selected class number per lesson type.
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

  const desired = new Map<LessonType, string>();
  for (const [key, value] of Object.entries(selection ?? {})) {
    if (typeof value !== "string") continue;
    const lessonType = resolveLessonType(key);
    if (!lessonType) continue;
    desired.set(lessonType, value);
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
  for (const rawEntry of timetable) {
    const entry = asRecord(rawEntry);
    if (!entry) continue;

    const lessonType = toLessonType(entry.lessonType);
    const selectedClassNo = desired.get(lessonType);
    if (selectedClassNo === undefined) continue;
    if (!classNoMatches(entry.classNo, selectedClassNo)) continue;

    const day = toWeekday(entry.day);
    if (day === null) continue;
    const start = formatHHmm(entry.startTime);
    const end = formatHHmm(entry.endTime);
    if (!start || !end) continue;

    const classNo =
      typeof entry.classNo === "string" || typeof entry.classNo === "number"
        ? String(entry.classNo).trim()
        : "";

    lessons.push({
      moduleCode: code,
      lessonType,
      classNo,
      day,
      start,
      end,
      venue: typeof entry.venue === "string" ? entry.venue : "",
      weeks: toWeeks(entry.weeks),
    });
  }

  return { code, title, credits, lessons };
}
