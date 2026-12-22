export type FormatAction =
  | "bold"
  | "italic"
  | "strikethrough"
  | "code"
  | "link"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulletList"
  | "numberedList"
  | "taskList"
  | "quote"
  | "codeBlock";

export interface TextEdit {
  value: string;
  from: number;
  to: number;
}

type InlineAction = "bold" | "italic" | "strikethrough" | "code";
type ListAction = "bulletList" | "numberedList" | "taskList";

interface Line {
  start: number;
  end: number;
  eol: string;
  text: string;
}

interface DeletionRange {
  start: number;
  end: number;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
const WHITESPACE = /\s/;

function isWordChar(char: string): boolean {
  return char !== "" && WORD_CHAR.test(char);
}

function codePointBefore(value: string, index: number): { char: string; start: number } {
  if (index <= 0) return { char: "", start: index };
  const low = value.charCodeAt(index - 1);
  if (low >= 0xdc00 && low <= 0xdfff && index >= 2) {
    const high = value.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) {
      return { char: value.slice(index - 2, index), start: index - 2 };
    }
  }
  return { char: value[index - 1], start: index - 1 };
}

function codePointAfter(value: string, index: number): { char: string; end: number } {
  if (index >= value.length) return { char: "", end: index };
  const cp = value.codePointAt(index);
  if (cp === undefined) return { char: "", end: index };
  const char = String.fromCodePoint(cp);
  return { char, end: index + char.length };
}

function wordBoundsAt(value: string, position: number): { start: number; end: number } | null {
  let start = position;
  while (start > 0) {
    const before = codePointBefore(value, start);
    if (!isWordChar(before.char)) break;
    start = before.start;
  }
  let end = position;
  while (end < value.length) {
    const after = codePointAfter(value, end);
    if (!isWordChar(after.char)) break;
    end = after.end;
  }
  return start < end ? { start, end } : null;
}

function clampIndex(value: string, index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(value.length, Math.trunc(index)));
}

function snapOutsideCrlf(value: string, index: number): number {
  if (index > 0 && index < value.length && value[index - 1] === "\r" && value[index] === "\n") {
    return index - 1;
  }
  return index;
}

function splitLines(value: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] !== "\n") continue;
    const end = i > start && value[i - 1] === "\r" ? i - 1 : i;
    lines.push({
      start,
      end,
      eol: value.slice(end, i + 1),
      text: value.slice(start, end),
    });
    start = i + 1;
  }
  lines.push({
    start,
    end: value.length,
    eol: "",
    text: value.slice(start),
  });
  return lines;
}

function lineIndexAt(lines: Line[], position: number): number {
  let low = 0;
  let high = lines.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (lines[mid].start <= position) low = mid;
    else high = mid - 1;
  }
  return low;
}

function touchedLineRange(
  lines: Line[],
  start: number,
  end: number,
): { first: number; last: number } {
  const first = lineIndexAt(lines, start);
  if (start === end) return { first, last: first };
  return { first, last: lineIndexAt(lines, end - 1) };
}

function isBlank(line: string): boolean {
  return line.trim() === "";
}

function rebuildLines(
  lines: Line[],
  texts: string[],
): { value: string; starts: number[] } {
  const starts: number[] = [];
  let value = "";
  for (let i = 0; i < lines.length; i++) {
    starts.push(value.length);
    value += texts[i] + lines[i].eol;
  }
  return { value, starts };
}

function shiftCaret(
  relative: number,
  indentLen: number,
  oldPrefixLen: number,
  newPrefixLen: number,
): number {
  if (relative < indentLen) return relative;
  const shifted = relative - oldPrefixLen + newPrefixLen;
  if (relative >= oldPrefixLen) return Math.max(0, shifted);
  return Math.max(indentLen, Math.min(newPrefixLen, shifted));
}

function caretOnLine(line: Line, position: number): number {
  return Math.max(0, Math.min(line.text.length, position - line.start));
}

function normalizeDeletionRanges(ranges: DeletionRange[]): DeletionRange[] {
  const sorted = ranges
    .filter((range) => range.end > range.start)
    .sort((a, b) => a.start - b.start);
  const merged: DeletionRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ start: range.start, end: range.end });
    }
  }
  return merged;
}

function applyDeletions(value: string, ranges: DeletionRange[]): string {
  let result = value;
  for (let i = ranges.length - 1; i >= 0; i--) {
    result = result.slice(0, ranges[i].start) + result.slice(ranges[i].end);
  }
  return result;
}

function mapThroughDeletions(position: number, ranges: DeletionRange[]): number {
  let removed = 0;
  for (const range of ranges) {
    if (position <= range.start) break;
    if (position < range.end) return range.start - removed;
    removed += range.end - range.start;
  }
  return position - removed;
}

interface InlineSpan {
  kind: InlineAction;
  outerStart: number;
  outerEnd: number;
  innerStart: number;
  innerEnd: number;
  markerLen: number;
}

interface DelimRun {
  start: number;
  end: number;
  length: number;
}

function scanCodeSpans(text: string): InlineSpan[] {
  const runs: DelimRun[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "`") {
      i++;
      continue;
    }
    const start = i;
    while (i < text.length && text[i] === "`") i++;
    runs.push({ start, end: i, length: i - start });
  }
  const spans: InlineSpan[] = [];
  let open: DelimRun | null = null;
  for (const run of runs) {
    if (!open) {
      open = run;
      continue;
    }
    if (run.length === open.length) {
      spans.push({
        kind: "code",
        outerStart: open.start,
        outerEnd: run.end,
        innerStart: open.end,
        innerEnd: run.start,
        markerLen: open.length,
      });
      open = null;
    }
  }
  return spans;
}

function addEmphasisSpan(
  spans: InlineSpan[],
  kind: InlineAction,
  outerStart: number,
  outerEnd: number,
  markerLen: number,
): void {
  const innerStart = outerStart + markerLen;
  const innerEnd = outerEnd - markerLen;
  if (innerStart > innerEnd) return;
  spans.push({ kind, outerStart, outerEnd, innerStart, innerEnd, markerLen });
}

function scanLineSpans(text: string): InlineSpan[] {
  const codeSpans = scanCodeSpans(text);
  const spans: InlineSpan[] = [...codeSpans];
  const mask = new Array<boolean>(text.length).fill(false);
  for (const span of codeSpans) {
    for (let i = span.outerStart; i < span.outerEnd; i++) mask[i] = true;
  }

  const stacks: Record<string, DelimRun[]> = { "*": [], "_": [], "~": [] };
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (mask[i] || (char !== "*" && char !== "_" && char !== "~")) {
      i++;
      continue;
    }
    const start = i;
    while (i < text.length && !mask[i] && text[i] === char) i++;
    const run: DelimRun = { start, end: i, length: i - start };
    if (char === "~" && run.length < 2) continue;

    const prev = start > 0 ? text[start - 1] : undefined;
    const next = i < text.length ? text[i] : undefined;
    let canOpen = next !== undefined && !WHITESPACE.test(next);
    let canClose = prev !== undefined && !WHITESPACE.test(prev);
    if (char === "_") {
      if (prev !== undefined && isWordChar(prev)) canOpen = false;
      if (next !== undefined && isWordChar(next)) canClose = false;
    }

    if (!canClose || stacks[char].length === 0) {
      if (canOpen) stacks[char].push(run);
      continue;
    }

    const stack = stacks[char];
    let closeLen = run.length;
    let opener = stack[stack.length - 1];
    if (char === "~") {
      while (closeLen >= 2 && stack.length > 0) {
        opener = stack[stack.length - 1];
        if (opener.length < 2) break;
        addEmphasisSpan(spans, "strikethrough", opener.start, run.end, 2);
        opener.length -= 2;
        closeLen -= 2;
        if (opener.length === 0) stack.pop();
      }
      continue;
    }

    while (closeLen > 0 && stack.length > 0) {
      opener = stack[stack.length - 1];
      const startLength = opener.length;
      const startCloseLen = closeLen;
      if (opener.length >= 2 && closeLen >= 2) {
        addEmphasisSpan(spans, "bold", opener.start, run.end, 2);
        opener.length -= 2;
        closeLen -= 2;
      }
      if (opener.length % 2 === 1 && closeLen % 2 === 1 && closeLen >= 1) {
        addEmphasisSpan(spans, "italic", opener.start, run.end, 1);
        opener.length -= 1;
        closeLen -= 1;
      }
      if (opener.length === 0) stack.pop();
      if (opener.length === startLength && closeLen === startCloseLen) break;
      if (opener.length < 0) break;
    }
  }

  return spans;
}

function findContainingSpan(
  spans: InlineSpan[],
  action: InlineAction,
  start: number,
  end: number,
  isCaret: boolean,
): InlineSpan | null {
  let best: InlineSpan | null = null;
  let bestWidth = Infinity;
  for (const span of spans) {
    if (span.kind !== action) continue;
    const contains = isCaret
      ? span.outerStart < start && start < span.outerEnd
      : span.outerStart <= start && end <= span.outerEnd;
    if (!contains) continue;
    const width = span.outerEnd - span.outerStart;
    if (width < bestWidth || (width === bestWidth && best !== null && span.outerStart > best.outerStart)) {
      best = span;
      bestWidth = width;
    }
  }
  return best;
}

function removeSpanFromText(
  text: string,
  span: InlineSpan,
  selStart: number,
  selEnd: number,
  isCaret: boolean,
): TextEdit {
  const inner = text.slice(span.innerStart, span.innerEnd);
  const newText =
    text.slice(0, span.outerStart) + inner + text.slice(span.outerEnd);
  const removedLength = span.outerEnd - span.outerStart - inner.length;
  const mapPosition = (position: number): number => {
    if (position <= span.outerStart) return position;
    if (position < span.innerStart) return span.outerStart;
    if (position <= span.innerEnd) {
      return span.outerStart + (position - span.innerStart);
    }
    if (position < span.outerEnd) return span.outerStart + inner.length;
    return position - removedLength;
  };
  if (isCaret) {
    const caret = mapPosition(selStart);
    return { value: newText, from: caret, to: caret };
  }
  return {
    value: newText,
    from: mapPosition(selStart),
    to: mapPosition(selEnd),
  };
}

function actionMarker(action: InlineAction): string {
  if (action === "bold") return "**";
  if (action === "italic") return "*";
  if (action === "strikethrough") return "~~";
  return "`";
}

function mergeContainedSpans(
  text: string,
  start: number,
  end: number,
  spans: InlineSpan[],
  action: InlineAction,
): TextEdit | null {
  const contained = spans.filter(
    (span) =>
      span.kind === action &&
      span.outerStart >= start &&
      span.outerEnd <= end,
  );
  if (contained.length === 0) return null;

  const rawRanges: DeletionRange[] = [];
  for (const span of contained) {
    if (span.innerStart > span.outerStart) {
      rawRanges.push({ start: span.outerStart, end: span.innerStart });
    }
    if (span.outerEnd > span.innerEnd) {
      rawRanges.push({ start: span.innerEnd, end: span.outerEnd });
    }
  }
  const ranges = normalizeDeletionRanges(rawRanges);
  const cleaned = applyDeletions(text, ranges);
  const newStart = mapThroughDeletions(start, ranges);
  const newEnd = mapThroughDeletions(end, ranges);
  const marker = actionMarker(action);
  const newText =
    cleaned.slice(0, newStart) +
    marker +
    cleaned.slice(newStart, newEnd) +
    marker +
    cleaned.slice(newEnd);
  return {
    value: newText,
    from: newStart + marker.length,
    to: newEnd + marker.length,
  };
}

// A wrapper that starts or ends partway through a span, or sits inside code, gives broken markdown.
function widenOverSpans(
  spans: InlineSpan[],
  action: InlineAction,
  start: number,
  end: number,
): { start: number; end: number } {
  let from = start;
  let to = end;
  let widened = true;
  while (widened) {
    widened = false;
    for (const span of spans) {
      if (span.kind !== action && span.kind !== "code") continue;
      const startsInside = from > span.outerStart && from < span.outerEnd && to > span.outerEnd;
      const endsInside = to > span.outerStart && to < span.outerEnd && from < span.outerStart;
      const insideCode =
        action !== "code" &&
        span.kind === "code" &&
        from >= span.outerStart &&
        to <= span.outerEnd &&
        to - from < span.outerEnd - span.outerStart;
      if (!startsInside && !endsInside && !insideCode) continue;
      from = Math.min(from, span.outerStart);
      to = Math.max(to, span.outerEnd);
      widened = true;
    }
  }
  return { start: from, end: to };
}

function formatInlineRangeOnLine(
  text: string,
  start: number,
  end: number,
  action: InlineAction,
): TextEdit {
  const spans = scanLineSpans(text);
  const containing = findContainingSpan(spans, action, start, end, false);
  if (containing) {
    return removeSpanFromText(text, containing, start, end, false);
  }
  const range = widenOverSpans(spans, action, start, end);
  const merged = mergeContainedSpans(text, range.start, range.end, spans, action);
  if (merged) return merged;
  const marker = actionMarker(action);
  const newText =
    text.slice(0, range.start) +
    marker +
    text.slice(range.start, range.end) +
    marker +
    text.slice(range.end);
  return {
    value: newText,
    from: range.start + marker.length,
    to: range.end + marker.length,
  };
}

function runLengthBefore(text: string, position: number, char: string): number {
  let count = 0;
  while (position - 1 - count >= 0 && text[position - 1 - count] === char) count++;
  return count;
}

function runLengthAfter(text: string, position: number, char: string): number {
  let count = 0;
  while (position + count < text.length && text[position + count] === char) count++;
  return count;
}

function removeAdjacent(
  text: string,
  position: number,
  amount: number,
): { value: string; caret: number } {
  return {
    value: text.slice(0, position - amount) + text.slice(position + amount),
    caret: position - amount,
  };
}

function formatEmptyPair(
  text: string,
  position: number,
  action: InlineAction,
): { value: string; caret: number } {
  if (action === "bold" || action === "italic") {
    const amount = action === "bold" ? 2 : 1;
    const isOn = (left: number, right: number): boolean =>
      action === "bold"
        ? left >= 2 && right >= 2
        : left % 2 === 1 && right % 2 === 1;

    const starLeft = runLengthBefore(text, position, "*");
    const starRight = runLengthAfter(text, position, "*");
    if (isOn(starLeft, starRight)) return removeAdjacent(text, position, amount);

    const underscoreLeft = runLengthBefore(text, position, "_");
    const underscoreRight = runLengthAfter(text, position, "_");
    if (isOn(underscoreLeft, underscoreRight)) {
      return removeAdjacent(text, position, amount);
    }

    const marker = action === "bold" ? "**" : "*";
    return {
      value: text.slice(0, position) + marker + marker + text.slice(position),
      caret: position + marker.length,
    };
  }

  const marker = action === "strikethrough" ? "~~" : "`";
  if (
    position >= marker.length &&
    text.slice(position - marker.length, position) === marker &&
    text.slice(position, position + marker.length) === marker
  ) {
    return removeAdjacent(text, position, marker.length);
  }
  return {
    value: text.slice(0, position) + marker + marker + text.slice(position),
    caret: position + marker.length,
  };
}

function formatEmptyInlineOnLine(
  text: string,
  position: number,
  action: InlineAction,
): { value: string; caret: number } {
  const spans = scanLineSpans(text);
  const containing = findContainingSpan(spans, action, position, position, true);
  if (containing) {
    const edit = removeSpanFromText(text, containing, position, position, true);
    return { value: edit.value, caret: edit.from };
  }

  // An empty pair typed between backticks must still toggle off.
  const removesPair = formatEmptyPair(text, position, action).value.length < text.length;
  const code =
    action === "code" || removesPair
      ? undefined
      : spans.find(
          (span) =>
            span.kind === "code" && span.outerStart < position && position < span.outerEnd,
        );
  const target = code
    ? { start: code.outerStart, end: code.outerEnd }
    : wordBoundsAt(text, position);
  if (target) {
    const edit = formatInlineRangeOnLine(text, target.start, target.end, action);
    return {
      value: edit.value,
      caret: edit.from + (position - target.start),
    };
  }

  return formatEmptyPair(text, position, action);
}

function applyEmptyInline(
  value: string,
  position: number,
  action: InlineAction,
): TextEdit {
  const lines = splitLines(value);
  const line = lines[lineIndexAt(lines, position)];
  const parsed = parseBlockLine(line.text);
  // Plain indentation is not a marker, so the caret may stay inside it.
  const hasMarker = parsed.kind !== null || parsed.container.includes(">");
  const localPosition = Math.max(
    hasMarker ? parsed.container.length + parsed.markerLen : 0,
    Math.min(line.text.length, position - line.start),
  );
  const result = formatEmptyInlineOnLine(line.text, localPosition, action);
  const caret = line.start + result.caret;
  return {
    value: value.slice(0, line.start) + result.value + value.slice(line.end),
    from: caret,
    to: caret,
  };
}

function trimSelection(
  value: string,
  start: number,
  end: number,
): { start: number; end: number } {
  let from = start;
  let to = end;
  while (from < to && WHITESPACE.test(value[from])) from++;
  while (to > from && WHITESPACE.test(value[to - 1])) to--;
  return { start: from, end: to };
}

function applyMultilineInline(
  value: string,
  start: number,
  end: number,
  action: InlineAction,
): TextEdit {
  const lines = splitLines(value);
  const { first, last } = touchedLineRange(lines, start, end);
  interface Candidate {
    index: number;
    ts: number;
    te: number;
    on: boolean;
  }
  const candidates: Candidate[] = [];
  for (let i = first; i <= last; i++) {
    const text = lines[i].text;
    if (text.trim() === "") continue;
    const parsed = parseBlockLine(text);
    const contentStart = parsed.container.length + parsed.markerLen;
    const lineStart =
      i === first ? Math.max(contentStart, start - lines[i].start) : contentStart;
    const lineEnd =
      i === last ? Math.min(text.length, end - lines[i].start) : text.length;
    let ts = lineStart;
    while (ts < lineEnd && WHITESPACE.test(text[ts])) ts++;
    let te = lineEnd;
    while (te > ts && WHITESPACE.test(text[te - 1])) te--;
    if (ts >= te) continue;
    const spans = scanLineSpans(text);
    const on = findContainingSpan(spans, action, ts, te, false) !== null;
    candidates.push({ index: i, ts, te, on });
  }
  if (candidates.length === 0) return { value, from: start, to: end };

  const allOn = candidates.every((candidate) => candidate.on);
  const newTexts = lines.map((line) => line.text);
  let firstChanged: { index: number; from: number } | null = null;
  let lastChanged: { index: number; to: number } | null = null;

  for (const candidate of candidates) {
    if (!allOn && candidate.on) continue;
    const edit = formatInlineRangeOnLine(
      lines[candidate.index].text,
      candidate.ts,
      candidate.te,
      action,
    );
    newTexts[candidate.index] = edit.value;
    if (firstChanged === null) {
      firstChanged = { index: candidate.index, from: edit.from };
    }
    lastChanged = { index: candidate.index, to: edit.to };
  }

  if (firstChanged === null || lastChanged === null) {
    return { value, from: start, to: end };
  }
  const rebuilt = rebuildLines(lines, newTexts);
  return {
    value: rebuilt.value,
    from: rebuilt.starts[firstChanged.index] + firstChanged.from,
    to: rebuilt.starts[lastChanged.index] + lastChanged.to,
  };
}

function applyInlineAction(
  value: string,
  start: number,
  end: number,
  action: InlineAction,
): TextEdit {
  if (start === end) return applyEmptyInline(value, start, action);
  const trimmed = trimSelection(value, start, end);
  if (trimmed.start === trimmed.end) {
    return applyEmptyInline(value, start, action);
  }
  const selected = value.slice(trimmed.start, trimmed.end);
  if (selected.includes("\n") || selected.includes("\r")) {
    return applyMultilineInline(value, trimmed.start, trimmed.end, action);
  }
  const lines = splitLines(value);
  const line = lines[lineIndexAt(lines, trimmed.start)];
  const parsed = parseBlockLine(line.text);
  const ts = Math.max(trimmed.start - line.start, parsed.container.length + parsed.markerLen);
  const te = Math.min(trimmed.end - line.start, line.text.length);
  if (ts >= te) return { value, from: start, to: end };
  const edit = formatInlineRangeOnLine(line.text, ts, te, action);
  return {
    value: value.slice(0, line.start) + edit.value + value.slice(line.end),
    from: line.start + edit.from,
    to: line.start + edit.to,
  };
}

function findExistingLink(
  lines: Line[],
  start: number,
  end: number,
): { matchStart: number; matchEnd: number; label: string } | null {
  const line = lines[lineIndexAt(lines, start)];
  if (end > line.end) return null;
  const pattern = /\[([^\]\n]*)\]\(([^)\n]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line.text)) !== null) {
    const matchStart = line.start + match.index;
    const matchEnd = matchStart + match[0].length;
    if (start === end) {
      if (start > matchStart && start < matchEnd) {
        return { matchStart, matchEnd, label: match[1] };
      }
    } else if (start >= matchStart && end <= matchEnd) {
      return { matchStart, matchEnd, label: match[1] };
    }
  }
  return null;
}

function urlBoundsAt(value: string, position: number): { start: number; end: number } | null {
  let start = position;
  while (start > 0 && !WHITESPACE.test(value[start - 1])) start--;
  let end = position;
  while (end < value.length && !WHITESPACE.test(value[end])) end++;
  while (end > start && /[.,;:!?]/.test(value[end - 1])) end--;
  if (start >= end || position < start || position > end) return null;
  return /^https?:\/\/\S+$/i.test(value.slice(start, end)) ? { start, end } : null;
}

function applyLink(value: string, start: number, end: number): TextEdit {
  const lines = splitLines(value);
  const existing = findExistingLink(lines, start, end);
  if (existing) {
    return {
      value:
        value.slice(0, existing.matchStart) +
        existing.label +
        value.slice(existing.matchEnd),
      from: existing.matchStart,
      to: existing.matchStart + existing.label.length,
    };
  }

  const trimmed = start === end ? null : trimSelection(value, start, end);
  const target =
    trimmed === null
      ? (urlBoundsAt(value, start) ?? wordBoundsAt(value, start))
      : trimmed.start < trimmed.end
        ? trimmed
        : null;

  if (!target) {
    const insertAt = trimmed ? trimmed.start : start;
    const replacement = "[text](url)";
    return {
      value: value.slice(0, insertAt) + replacement + value.slice(insertAt),
      from: insertAt + 1,
      to: insertAt + 5,
    };
  }

  const text = value.slice(target.start, target.end);
  if (/^https?:\/\/\S+$/i.test(text)) {
    return {
      value:
        value.slice(0, target.start) +
        `[${text}](${text})` +
        value.slice(target.end),
      from: target.start + 1,
      to: target.start + 1 + text.length,
    };
  }
  const replacement = `[${text}](url)`;
  const urlStart = target.start + 1 + text.length + 2;
  return {
    value: value.slice(0, target.start) + replacement + value.slice(target.end),
    from: urlStart,
    to: urlStart + 3,
  };
}

interface ParsedBlockLine {
  container: string;
  kind: "heading" | "bullet" | "numbered" | "task" | null;
  level: number | null;
  markerLen: number;
  content: string;
}

const TASK_REST_RE = /^\[([ xX])\](?:([ \t]+)(.*))?$/;

function splitContainer(text: string): { container: string; rest: string } {
  let index = 0;
  while (
    index < text.length &&
    (text[index] === " " || text[index] === "\t")
  ) {
    index++;
  }
  while (text[index] === ">") {
    index++;
    if (text[index] === " ") index++;
    while (
      index < text.length &&
      (text[index] === " " || text[index] === "\t")
    ) {
      index++;
    }
  }
  return { container: text.slice(0, index), rest: text.slice(index) };
}

function parseBlockLine(text: string): ParsedBlockLine {
  const { container, rest } = splitContainer(text);
  const heading = /^(#{1,6})([ \t]+)(.*)$/.exec(rest);
  if (heading) {
    return {
      container,
      kind: "heading",
      level: heading[1].length,
      markerLen: heading[1].length + heading[2].length,
      content: heading[3],
    };
  }
  const list = /^([-*+]|\d{1,9}[.)])([ \t]+)(.*)$/.exec(rest);
  if (list) {
    const marker = list[1];
    const spacing = list[2];
    const after = list[3];
    const task = TASK_REST_RE.exec(after);
    if (task) {
      const content = task[3] ?? "";
      const taskPrefixLen = after.length - content.length;
      return {
        container,
        kind: "task",
        level: null,
        markerLen: marker.length + spacing.length + taskPrefixLen,
        content,
      };
    }
    return {
      container,
      kind: /^[-*+]$/.test(marker) ? "bullet" : "numbered",
      level: null,
      markerLen: marker.length + spacing.length,
      content: after,
    };
  }
  return {
    container,
    kind: null,
    level: null,
    markerLen: 0,
    content: rest,
  };
}

interface LineChangeInfo {
  indentLen: number;
  oldPrefixLen: number;
  newPrefixLen: number;
}

function finishLineEdit(
  lines: Line[],
  newTexts: string[],
  infos: Map<number, LineChangeInfo>,
  start: number,
  end: number,
  first: number,
  last: number,
): TextEdit {
  const rebuilt = rebuildLines(lines, newTexts);
  if (start === end) {
    const line = lines[first];
    const relative = caretOnLine(line, start);
    const info = infos.get(first);
    const newRelative = info
      ? shiftCaret(relative, info.indentLen, info.oldPrefixLen, info.newPrefixLen)
      : relative;
    const caret = rebuilt.starts[first] + newRelative;
    return { value: rebuilt.value, from: caret, to: caret };
  }
  return {
    value: rebuilt.value,
    from: rebuilt.starts[first],
    to: rebuilt.starts[last] + newTexts[last].length,
  };
}

function applyHeadingAction(
  value: string,
  start: number,
  end: number,
  level: number,
): TextEdit {
  const lines = splitLines(value);
  const { first, last } = touchedLineRange(lines, start, end);
  const touched: number[] = [];
  for (let i = first; i <= last; i++) touched.push(i);

  const allBlank = touched.every((i) => isBlank(lines[i].text));
  if (allBlank) {
    if (first === last) {
      const line = lines[first];
      const marker = `${"#".repeat(level)} `;
      const newText = line.text + marker;
      return {
        value: value.slice(0, line.start) + newText + value.slice(line.end),
        from: line.start + newText.length,
        to: line.start + newText.length,
      };
    }
    return { value, from: start, to: end };
  }

  const nonBlank = touched.filter((i) => !isBlank(lines[i].text));
  const parsed = new Map<number, ParsedBlockLine>();
  for (const i of nonBlank) parsed.set(i, parseBlockLine(lines[i].text));
  const allAlready = nonBlank.every((i) => {
    const info = parsed.get(i)!;
    return info.kind === "heading" && info.level === level;
  });

  const newTexts = lines.map((line) => line.text);
  const infos = new Map<number, LineChangeInfo>();
  for (const i of nonBlank) {
    const info = parsed.get(i)!;
    const oldPrefixLen = info.container.length + info.markerLen;
    if (allAlready) {
      newTexts[i] = info.container + info.content;
      infos.set(i, {
        indentLen: info.container.length,
        oldPrefixLen,
        newPrefixLen: info.container.length,
      });
    } else {
      const marker = `${"#".repeat(level)} `;
      newTexts[i] = info.container + marker + info.content;
      infos.set(i, {
        indentLen: info.container.length,
        oldPrefixLen,
        newPrefixLen: info.container.length + marker.length,
      });
    }
  }
  return finishLineEdit(lines, newTexts, infos, start, end, first, last);
}

function applyListAction(
  value: string,
  start: number,
  end: number,
  action: ListAction,
): TextEdit {
  const lines = splitLines(value);
  const { first, last } = touchedLineRange(lines, start, end);
  const touched: number[] = [];
  for (let i = first; i <= last; i++) touched.push(i);

  const allBlank = touched.every((i) => isBlank(lines[i].text));
  if (allBlank) {
    if (first === last) {
      const line = lines[first];
      const marker =
        action === "bulletList"
          ? "- "
          : action === "numberedList"
            ? "1. "
            : "- [ ] ";
      const newText = line.text + marker;
      return {
        value: value.slice(0, line.start) + newText + value.slice(line.end),
        from: line.start + newText.length,
        to: line.start + newText.length,
      };
    }
    return { value, from: start, to: end };
  }

  const targetKind =
    action === "bulletList"
      ? "bullet"
      : action === "numberedList"
        ? "numbered"
        : "task";
  const nonBlank = touched.filter((i) => !isBlank(lines[i].text));
  const parsed = new Map<number, ParsedBlockLine>();
  for (const i of nonBlank) parsed.set(i, parseBlockLine(lines[i].text));
  const allAlready = nonBlank.every(
    (i) => parsed.get(i)?.kind === targetKind,
  );

  const newTexts = lines.map((line) => line.text);
  const infos = new Map<number, LineChangeInfo>();
  let counter = 1;
  for (const i of nonBlank) {
    const info = parsed.get(i)!;
    const oldPrefixLen = info.container.length + info.markerLen;
    if (allAlready) {
      newTexts[i] = info.container + info.content;
      infos.set(i, {
        indentLen: info.container.length,
        oldPrefixLen,
        newPrefixLen: info.container.length,
      });
      continue;
    }
    if (action === "taskList" && info.kind === "task") {
      infos.set(i, {
        indentLen: info.container.length,
        oldPrefixLen,
        newPrefixLen: oldPrefixLen,
      });
      continue;
    }
    const marker =
      action === "bulletList"
        ? "- "
        : action === "numberedList"
          ? `${counter++}. `
          : "- [ ] ";
    newTexts[i] = info.container + marker + info.content;
    infos.set(i, {
      indentLen: info.container.length,
      oldPrefixLen,
      newPrefixLen: info.container.length + marker.length,
    });
  }
  return finishLineEdit(lines, newTexts, infos, start, end, first, last);
}

function applyQuote(value: string, start: number, end: number): TextEdit {
  const lines = splitLines(value);
  const { first, last } = touchedLineRange(lines, start, end);
  let allQuoted = true;
  for (let i = first; i <= last; i++) {
    if (!/^[ \t]*>/.test(lines[i].text)) {
      allQuoted = false;
      break;
    }
  }

  const newTexts = lines.map((line) => line.text);
  const infos = new Map<number, LineChangeInfo>();
  for (let i = first; i <= last; i++) {
    const text = lines[i].text;
    if (allQuoted) {
      const match = /^([ \t]*)>( ?)(.*)$/.exec(text);
      if (!match) continue;
      newTexts[i] = match[1] + match[3];
      infos.set(i, {
        indentLen: match[1].length,
        oldPrefixLen: match[1].length + 1 + match[2].length,
        newPrefixLen: match[1].length,
      });
    } else if (text.trim() === "") {
      const single = first === last;
      newTexts[i] = single ? `> ${text}` : ">";
      infos.set(i, {
        indentLen: 0,
        oldPrefixLen: 0,
        newPrefixLen: single ? 2 : 1,
      });
    } else {
      newTexts[i] = `> ${text}`;
      infos.set(i, { indentLen: 0, oldPrefixLen: 0, newPrefixLen: 2 });
    }
  }
  return finishLineEdit(lines, newTexts, infos, start, end, first, last);
}

interface FenceLine {
  char: "`" | "~";
  length: number;
  info: string;
}

function fenceInfo(text: string): FenceLine | null {
  const match = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(text);
  if (!match) return null;
  const run = match[1];
  return {
    char: run[0] as "`" | "~",
    length: run.length,
    info: match[2],
  };
}

interface CodeBlockRange {
  openIndex: number;
  closeIndex: number;
}

function computeCodeBlocks(lines: Line[]): CodeBlockRange[] {
  const blocks: CodeBlockRange[] = [];
  let open: { index: number; char: "`" | "~"; length: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const info = fenceInfo(lines[i].text);
    if (!open) {
      if (info) {
        open = { index: i, char: info.char, length: info.length };
      }
      continue;
    }
    if (
      info &&
      info.char === open.char &&
      info.length >= open.length &&
      info.info.trim() === ""
    ) {
      blocks.push({ openIndex: open.index, closeIndex: i });
      open = null;
    }
  }
  return blocks;
}

function computeDeletionRanges(
  lines: Line[],
  removed: Set<number>,
): DeletionRange[] {
  const sorted = [...removed].sort((a, b) => a - b);
  const ranges: DeletionRange[] = [];
  let index = 0;
  while (index < sorted.length) {
    const a = sorted[index];
    let b = a;
    while (index + 1 < sorted.length && sorted[index + 1] === b + 1) {
      index++;
      b = sorted[index];
    }
    index++;
    let start: number;
    let end: number;
    if (b < lines.length - 1) {
      start = lines[a].start;
      end = lines[b + 1].start;
    } else if (a > 0) {
      start = lines[a - 1].end;
      end = lines[lines.length - 1].end;
    } else {
      start = 0;
      end = lines[lines.length - 1].end;
    }
    ranges.push({ start, end });
  }
  return ranges;
}

function applyCodeBlock(value: string, start: number, end: number): TextEdit {
  const lines = splitLines(value);
  const { first, last } = touchedLineRange(lines, start, end);
  const docNewline = value.includes("\r\n") ? "\r\n" : "\n";

  const blocks = computeCodeBlocks(lines);
  const block = blocks.find(
    (candidate) =>
      first >= candidate.openIndex && last <= candidate.closeIndex,
  );
  if (block) {
    const removed = new Set<number>([block.openIndex, block.closeIndex]);
    const ranges = computeDeletionRanges(lines, removed);
    const newValue = applyDeletions(value, ranges);
    if (start === end) {
      const caret = mapThroughDeletions(start, ranges);
      return { value: newValue, from: caret, to: caret };
    }
    const touchesFence = first <= block.openIndex || last >= block.closeIndex;
    const contentStartLine = block.openIndex + 1;
    const contentEndLine = block.closeIndex - 1;
    if (touchesFence && contentStartLine <= contentEndLine) {
      return {
        value: newValue,
        from: mapThroughDeletions(lines[contentStartLine].start, ranges),
        to: mapThroughDeletions(lines[contentEndLine].end, ranges),
      };
    }
    if (touchesFence) {
      const point = mapThroughDeletions(start, ranges);
      return { value: newValue, from: point, to: point };
    }
    return {
      value: newValue,
      from: mapThroughDeletions(start, ranges),
      to: mapThroughDeletions(end, ranges),
    };
  }

  if (start === end && isBlank(lines[first].text)) {
    const line = lines[first];
    const fence = "```";
    const openNl = line.eol || docNewline;
    const openInsert = fence + openNl;
    const openPos = line.start;
    let newValue: string;
    if (line.eol.length > 0) {
      const closePos = line.end + line.eol.length;
      newValue =
        value.slice(0, openPos) +
        openInsert +
        value.slice(openPos, closePos) +
        fence +
        openNl +
        value.slice(closePos);
    } else {
      newValue =
        value.slice(0, openPos) +
        openInsert +
        line.text +
        docNewline +
        fence +
        value.slice(line.end);
    }
    const caret = openPos + openInsert.length;
    return { value: newValue, from: caret, to: caret };
  }

  let maxRun = 0;
  let currentRun = 0;
  for (let i = first; i <= last; i++) {
    for (const char of lines[i].text) {
      if (char === "`") {
        currentRun++;
        if (currentRun > maxRun) maxRun = currentRun;
      } else {
        currentRun = 0;
      }
    }
    currentRun = 0;
  }
  const fence = "`".repeat(Math.max(3, maxRun + 1));
  const openNl = lines[first].eol || docNewline;
  const closeNl = lines[last].eol || docNewline;
  const openStr = fence + openNl;
  const closeStr = closeNl + fence;
  const openPos = lines[first].start;
  const closePos = lines[last].end;
  const newValue =
    value.slice(0, openPos) +
    openStr +
    value.slice(openPos, closePos) +
    closeStr +
    value.slice(closePos);
  const contentStart = openPos + openStr.length;
  const contentEnd = closePos + openStr.length;
  if (start === end) {
    const relative = caretOnLine(lines[first], start);
    const caret = contentStart + relative;
    return { value: newValue, from: caret, to: caret };
  }
  return { value: newValue, from: contentStart, to: contentEnd };
}

export function applyFormat(
  value: string,
  from: number,
  to: number,
  action: FormatAction,
): TextEdit {
  let start = clampIndex(value, from);
  let end = clampIndex(value, to);
  if (start > end) [start, end] = [end, start];
  start = snapOutsideCrlf(value, start);
  end = snapOutsideCrlf(value, end);
  if (start > end) [start, end] = [end, start];

  switch (action) {
    case "bold":
    case "italic":
    case "strikethrough":
    case "code":
      return applyInlineAction(value, start, end, action);
    case "link":
      return applyLink(value, start, end);
    case "heading1":
      return applyHeadingAction(value, start, end, 1);
    case "heading2":
      return applyHeadingAction(value, start, end, 2);
    case "heading3":
      return applyHeadingAction(value, start, end, 3);
    case "bulletList":
    case "numberedList":
    case "taskList":
      return applyListAction(value, start, end, action);
    case "quote":
      return applyQuote(value, start, end);
    case "codeBlock":
      return applyCodeBlock(value, start, end);
  }
}
