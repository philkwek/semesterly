// Deterministic check for tasks that are probably the same piece of work, from
// the module, the title and how close the due dates are. Pure, no AI.

import type { ID, ISODateTime, Task } from "@/lib/types";

const HOUR_MS = 60 * 60_000;
/** Same title with a number ("Problem Set 3"): the number already identifies it. */
const NUMBERED_WINDOW_MS = 14 * 24 * HOUR_MS;
/** Same title without a number ("Weekly quiz"): could be a different week's. */
const UNNUMBERED_WINDOW_MS = 3 * 24 * HOUR_MS;
/** Similar title, or the module is unknown on one side. */
const CLOSE_WINDOW_MS = 36 * HOUR_MS;
/** Shared words / average words, for titles that are not the same. */
const SIMILAR_THRESHOLD = 0.6;

const SHORT_FORMS: Record<string, string> = {
  ps: "problem set",
  pset: "problem set",
  psets: "problem set",
  hw: "homework",
  tut: "tutorial",
  tuts: "tutorial",
  asgn: "assignment",
  asg: "assignment",
  asgt: "assignment",
  assg: "assignment",
  assgn: "assignment",
  assn: "assignment",
  asst: "assignment",
  assign: "assignment",
  lec: "lecture",
  proj: "project",
  mt: "midterm",
  ex: "exercise",
  prac: "practical",
  pres: "presentation",
};

const ROMAN: Record<string, string> = {
  ii: "2", iii: "3", iv: "4", vi: "6", vii: "7", viii: "8", ix: "9",
};

/** Words that don't change which piece of work a title means. */
const FILLER = new Set([
  "submission", "submit", "submitting", "due", "deadline", "graded", "upload", "finish",
  "complete", "do", "canvas", "the", "a", "an", "for", "of", "to", "and", "on", "in",
  "no", "number",
]);

/** Extra words that make it different work: "Lecture 3" is not "Lecture 3 quiz". */
const TYPE_WORDS = new Set([
  "assignment", "problem", "homework", "quiz", "exam", "midterm", "test", "lab", "tutorial",
  "lecture", "project", "reading", "essay", "report", "presentation", "exercise", "practical",
  "review", "reflection",
]);

const MODULE_CODE_RE = /(?<![a-z0-9])(?:[a-z]{2,5}-)?[a-z]{2,4}\d{4}[a-z]{0,2}(?![a-z0-9])/g;
const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE_RES = [
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\b`, "g"),
  new RegExp(`\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, "g"),
];

export interface TitleKey {
  words: Set<string>;
  /** Numbers and part letters, e.g. ["3"], ["1", "3"], ["3", "part b"]. */
  numbers: string[];
}

function singular(word: string): string {
  if (word === "quizzes") return "quiz";
  return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

/** Splits a title into comparable words and the numbers that tell items apart. */
export function titleKey(title: string): TitleKey {
  let text = title.normalize("NFKC").toLowerCase().replace(/['’]/g, "");
  text = text
    .replace(MODULE_CODE_RE, " ")
    .replace(/\bay\d{2,4}(?:[/-]?\d{2,4})?\b/g, " ")
    .replace(/\d+(?:\.\d+)?\s*(?:%|marks?\b|points?\b|pts?\b)/g, " ")
    .replace(/\b20\d{2}\b/g, " ")
    .replace(/\bmid[\s-]+term/g, "midterm");
  for (const re of DATE_RES) text = text.replace(re, " ");
  // "ps3" -> "ps 3", "3rd" -> "3"; "3b" stays whole.
  text = text.replace(/(\p{L})(\d)/gu, "$1 $2").replace(/\b(\d+)(?:st|nd|rd|th)\b/g, "$1");

  const numbers: string[] = [];
  const words: string[] = [];
  const tokens = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const next = tokens[i + 1];
    if ((token === "part" || token === "section") && next && /^[a-z]$/.test(next)) {
      numbers.push(`part ${next}`);
      i++;
      continue;
    }
    const num = /^(\d+)([a-z]?)$/.exec(token);
    if (num) numbers.push(`${Number(num[1])}${num[2]}`);
    else if (ROMAN[token]) numbers.push(ROMAN[token]);
    else words.push(...(SHORT_FORMS[token] ?? singular(token)).split(" "));
  }
  const kept = words.filter((word) => !FILLER.has(word));
  return { words: new Set(kept.length > 0 ? kept : words), numbers: numbers.sort() };
}

function sameNumbers(a: TitleKey, b: TitleKey): boolean {
  return a.numbers.length === b.numbers.length && a.numbers.every((n, i) => n === b.numbers[i]);
}

/** True when both titles carry numbers and they differ ("Problem Set 3" / "PS4"). */
export function numbersConflict(a: string, b: string): boolean {
  const ka = titleKey(a);
  const kb = titleKey(b);
  return ka.numbers.length > 0 && kb.numbers.length > 0 && !sameNumbers(ka, kb);
}

type TitleMatch = "same" | "similar" | null;

function compareKeys(a: TitleKey, b: TitleKey): TitleMatch {
  if (!sameNumbers(a, b)) return null;
  // "3" and "Problem Set 3" say too little about each other.
  if (a.words.size === 0 || b.words.size === 0) return null;
  const [small, large] = a.words.size <= b.words.size ? [a.words, b.words] : [b.words, a.words];
  const shared = [...small].filter((word) => large.has(word)).length;
  if (shared === small.size && shared === large.size) return "same";

  const extras = [
    ...[...small].filter((word) => !large.has(word)),
    ...[...large].filter((word) => !small.has(word)),
  ];
  if (extras.some((word) => TYPE_WORDS.has(word))) return null;
  // "Lab 2" / "Lab 2: Data Cleaning": the number is enough once the rest is contained.
  if (a.numbers.length > 0 && shared === small.size) return "similar";
  return (2 * shared) / (small.size + large.size) >= SIMILAR_THRESHOLD ? "similar" : null;
}

function dueGap(a: ISODateTime | null, b: ISODateTime | null): number | null {
  if (!a || !b) return null;
  const gap = Math.abs(Date.parse(a) - Date.parse(b));
  return Number.isFinite(gap) ? gap : null;
}

/** What the matcher needs to know about a task or a pending item. */
export interface MatchInput {
  title: string;
  moduleId: ID | null;
  due: ISODateTime | null;
}

function isMatch(
  a: MatchInput,
  aKey: TitleKey,
  b: MatchInput,
  bKey: TitleKey,
): { title: "same" | "similar"; gap: number | null } | null {
  const moduleKnown = a.moduleId !== null && b.moduleId !== null;
  if (moduleKnown && a.moduleId !== b.moduleId) return null;
  const title = compareKeys(aKey, bKey);
  if (!title) return null;
  const gap = dueGap(a.due, b.due);

  if (!moduleKnown) {
    return title === "same" && gap !== null && gap <= CLOSE_WINDOW_MS ? { title, gap } : null;
  }
  if (title === "similar") {
    return gap !== null && gap <= CLOSE_WINDOW_MS ? { title, gap } : null;
  }
  const window = aKey.numbers.length > 0 ? NUMBERED_WINDOW_MS : UNNUMBERED_WINDOW_MS;
  return gap === null || gap <= window ? { title, gap } : null;
}

/**
 * Prepares `tasks` once and returns a function that lists the ones an item
 * probably duplicates, best match first (same title before similar, then the
 * closest due date).
 */
export function createTaskMatcher<T extends MatchInput = Task>(
  tasks: T[],
): (item: MatchInput) => T[] {
  const prepared = tasks.map((task) => ({ task, key: titleKey(task.title) }));
  return (item) => {
    const itemKey = titleKey(item.title);
    return prepared
      .flatMap(({ task, key }) => {
        const match = isMatch(item, itemKey, task, key);
        return match ? [{ task, ...match }] : [];
      })
      .sort((a, b) => {
        if (a.title !== b.title) return a.title === "same" ? -1 : 1;
        return (a.gap ?? Infinity) === (b.gap ?? Infinity)
          ? 0
          : (a.gap ?? Infinity) - (b.gap ?? Infinity);
      })
      .map(({ task }) => task);
  };
}
