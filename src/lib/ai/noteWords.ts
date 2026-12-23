// Word-level comparison for the organise-note feature. Reduction ignores
// Markdown layout (order, lists, headings, tables, emphasis) while keeping
// every word, number, symbol and checkbox state. Pure.

const FENCE_RE = /^(`{3,}|~{3,})(.*)$/;
const HEADING_RE = /^(#{1,6})[ \t]+/;
const HEADING_MARK_RE = /^#{1,6}(?:[ \t]+|$)/;
const LIST_MARK_RE = /^(?:[-*+](?:[ \t]+|$)|\d+[.)](?:[ \t]+|$)|•[ \t]*)/;
const TABLE_SEP_RE = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/;
const RULE_RE = /^(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const TRAILING_PUNCT_RE = /[,;:.]+$/;
const MAX_NEW_HEADING_WORDS = 10;
const UNCHECKED_TOKEN = "\uE000unchecked\uE001";
const CHECKED_TOKEN = "\uE000checked\uE001";

interface ParsedLine {
  words: string[];
  headingWords: string[] | null;
}

function stripContainer(line: string): string {
  let rest = line.replace(/^[ \t]*/, "");
  while (rest.startsWith(">")) {
    rest = rest.slice(1).replace(/^[ \t]*/, "");
  }
  return rest;
}

function fenceInfo(line: string): { char: string; length: number; info: string } | null {
  const rest = stripContainer(line);
  const match = FENCE_RE.exec(rest);
  if (!match) return null;
  return { char: match[1][0], length: match[1].length, info: match[2] };
}

function removePairedMarks(text: string): string {
  return text
    .replace(/\*\*(?=\S)([\s\S]*?)(?<=\S)\*\*/g, "$1")
    .replace(
      /(?<![\p{L}\p{N}_])__(?=\S)([\s\S]*?)(?<=\S)__(?![\p{L}\p{N}_])/gu,
      "$1",
    )
    .replace(/~~(?=\S)([\s\S]*?)(?<=\S)~~/g, "$1")
    .replace(/(?<!\*)\*(?!\*)(?=\S)([\s\S]*?)(?<=\S)(?<!\*)\*(?!\*)/g, "$1")
    .replace(
      /(?<![\p{L}\p{N}_])_(?!_)(?=\S)([\s\S]*?)(?<=\S)_(?![\p{L}\p{N}_])/gu,
      "$1",
    )
    .replace(/`(?=\S)([\s\S]*?)(?<=\S)`/g, "$1");
}

function reduceLine(line: string): string[] {
  let rest = stripContainer(line);
  const trimmed = rest.trim();
  if (trimmed.includes("|") && TABLE_SEP_RE.test(trimmed)) return [];
  if (RULE_RE.test(trimmed)) return [];

  let changed = true;
  let rounds = 0;
  while (changed && rounds < 3) {
    const before = rest;
    rest = rest.replace(HEADING_MARK_RE, "");
    rest = rest.replace(LIST_MARK_RE, "");
    changed = rest !== before;
    rounds++;
  }

  rest = rest.replace(/\|/g, " ");
  rest = removePairedMarks(rest);
  rest = rest
    .replace(/\[ \]/g, ` ${UNCHECKED_TOKEN} `)
    .replace(/\[x\]/g, ` ${CHECKED_TOKEN} `);

  const words: string[] = [];
  for (const token of rest.split(/\s+/)) {
    if (!token) continue;
    if (token === UNCHECKED_TOKEN) {
      words.push("[ ]");
      continue;
    }
    if (token === CHECKED_TOKEN) {
      words.push("[x]");
      continue;
    }
    const word = token.replace(TRAILING_PUNCT_RE, "");
    if (word) words.push(word);
  }
  return words;
}

function parseLines(text: string, markHeadings: boolean): ParsedLine[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const parsed: ParsedLine[] = [];
  let openFence: { char: string; length: number } | null = null;

  for (const line of lines) {
    if (openFence) {
      const fence = fenceInfo(line);
      if (
        fence &&
        fence.char === openFence.char &&
        fence.length >= openFence.length &&
        fence.info.trim() === ""
      ) {
        openFence = null;
        parsed.push({ words: [], headingWords: null });
        continue;
      }
      parsed.push({ words: reduceLine(line), headingWords: null });
      continue;
    }

    const fence = fenceInfo(line);
    if (fence) {
      openFence = { char: fence.char, length: fence.length };
      const language = fence.info.trim().split(/\s+/)[0] ?? "";
      parsed.push({ words: language ? [language] : [], headingWords: null });
      continue;
    }

    const container = stripContainer(line);
    if (markHeadings && HEADING_RE.test(container)) {
      parsed.push({ words: [], headingWords: reduceLine(line) });
      continue;
    }
    parsed.push({ words: reduceLine(line), headingWords: null });
  }
  return parsed;
}

function countWords(words: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of words) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return counts;
}

function sameMultiset(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const counts = countWords(left);
  for (const word of right) {
    const count = counts.get(word) ?? 0;
    if (count === 0) return false;
    if (count === 1) counts.delete(word);
    else counts.set(word, count - 1);
  }
  return counts.size === 0;
}

function lowerWords(words: string[]): string[] {
  return words.map((word) => word.toLowerCase());
}

function canSubtract(missing: Map<string, number>, words: string[]): boolean {
  const needed = countWords(words);
  for (const [word, count] of needed) {
    if ((missing.get(word) ?? 0) < count) return false;
  }
  return true;
}

function subtract(missing: Map<string, number>, words: string[]): void {
  for (const word of words) {
    const left = (missing.get(word) ?? 0) - 1;
    if (left > 0) missing.set(word, left);
    else missing.delete(word);
  }
}

/** A line's leading label, e.g. "sorting" in "sorting: bubble O(n^2)", or null. */
function leadingLabel(words: string[], line: string): string[] | null {
  const colon = line.search(/:(?:\s|$)/);
  if (colon < 0) return null;
  const label = reduceLine(line.slice(0, colon));
  return label.length > 0 && label.length < words.length ? label : null;
}

/**
 * Compares the words of the original note with a reorganised result.
 * Order is ignored but counts matter. New headings are allowed, except when a
 * heading is longer than 10 words; then it is smuggled text and its words are
 * reported as added. A heading can stand in for a source line, or for the
 * label at the start of one ("sorting: ..."), only when its words equal it
 * (ignoring capitals) and all of them are still missing.
 */
export function noteWordDiff(
  source: string,
  result: string,
): { added: string[]; removed: string[] } {
  const parsedSource = parseLines(source, false);
  const sourceLines = parsedSource.map((line) => line.words);
  const rawSource = source.replace(/\r\n?/g, "\n").split("\n");
  // What a heading may stand in for: whole lines and the labels that start them.
  const headingSources = sourceLines.flatMap((words, index) => {
    const label = leadingLabel(words, rawSource[index]);
    return label ? [words, label] : [words];
  });
  const sourceWords = sourceLines.flat();
  const resultLines = parseLines(result, true);

  const resultNonHeadingWords: string[] = [];
  for (const line of resultLines) {
    if (line.headingWords === null) resultNonHeadingWords.push(...line.words);
  }

  const sourceCount = countWords(sourceWords);
  const resultCount = countWords(resultNonHeadingWords);
  const missing = new Map<string, number>();
  for (const [word, count] of sourceCount) {
    const left = count - (resultCount.get(word) ?? 0);
    if (left > 0) missing.set(word, left);
  }
  const extra = new Map<string, number>();
  for (const [word, count] of resultCount) {
    const left = count - (sourceCount.get(word) ?? 0);
    if (left > 0) extra.set(word, left);
  }

  const forcedAdded = new Set<number>();
  for (let i = 0; i < resultLines.length; i++) {
    const headingWords = resultLines[i].headingWords;
    if (headingWords === null || headingWords.length === 0) continue;
    const lowered = lowerWords(headingWords);
    const match = headingSources.find(
      (words) => sameMultiset(lowerWords(words), lowered) && canSubtract(missing, words),
    );
    if (match) {
      subtract(missing, match);
      continue;
    }
    if (headingWords.length > MAX_NEW_HEADING_WORDS) forcedAdded.add(i);
  }

  const removed: string[] = [];
  const missingLeft = new Map(missing);
  for (const word of sourceWords) {
    const left = missingLeft.get(word) ?? 0;
    if (left <= 0) continue;
    removed.push(word);
    if (left === 1) missingLeft.delete(word);
    else missingLeft.set(word, left - 1);
  }

  const added: string[] = [];
  const extraLeft = new Map(extra);
  for (let i = 0; i < resultLines.length; i++) {
    const line = resultLines[i];
    if (line.headingWords !== null) {
      if (forcedAdded.has(i)) added.push(...line.headingWords);
      continue;
    }
    for (const word of line.words) {
      const left = extraLeft.get(word) ?? 0;
      if (left <= 0) continue;
      added.push(word);
      if (left === 1) extraLeft.delete(word);
      else extraLeft.set(word, left - 1);
    }
  }

  return { added, removed };
}
