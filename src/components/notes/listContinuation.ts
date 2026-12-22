export interface ListContinuationResult {
  value: string;
  caret: number;
}

const LIST_ITEM_PATTERN = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(.*)$/;
const TASK_BODY_PATTERN = /^\[([ xX])\](?:([ \t]+)(.*))?$/;

function nextMarker(marker: string): string {
  const ordered = /^(\d{1,9})([.)])$/.exec(marker);
  if (!ordered) return marker;
  const digits = ordered[1];
  const delimiter = ordered[2];
  const next = String(Number(digits) + 1);
  const padded = digits.startsWith("0") ? next.padStart(digits.length, "0") : next;
  return `${padded}${delimiter}`;
}

/**
 * Handle Enter inside a markdown list item.
 *
 * Returns the new value and caret position, or null when the caret's line is
 * not a list item (so the caller should let the browser insert a newline).
 */
export function continueMarkdownList(
  value: string,
  selectionStart: number,
  selectionEnd: number = selectionStart,
): ListContinuationResult | null {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const nextNewline = value.indexOf("\n", end);
  let contentEnd = nextNewline === -1 ? value.length : nextNewline;
  if (contentEnd > lineStart && value[contentEnd - 1] === "\r") {
    contentEnd -= 1;
  }

  const line = value.slice(lineStart, contentEnd);
  const match = LIST_ITEM_PATTERN.exec(line);
  if (!match) return null;

  const indent = match[1];
  const marker = match[2];
  const spacing = match[3];
  const rest = match[4];

  const taskMatch = TASK_BODY_PATTERN.exec(rest);
  const hasTask = taskMatch !== null;
  const itemText = hasTask ? taskMatch[3] ?? "" : rest;

  if (itemText.trim() === "") {
    // Enter on an empty item ends the list: clear the item's marker line.
    return {
      value: value.slice(0, lineStart) + value.slice(contentEnd),
      caret: lineStart,
    };
  }

  // Splitting inside the marker would duplicate it, so leave a plain newline to the editor.
  if (start < contentEnd - itemText.length) return null;

  const newline = value.includes("\r\n") ? "\r\n" : "\n";
  const taskSpacing = hasTask ? taskMatch[2] ?? " " : "";
  const continuation =
    indent +
    nextMarker(marker) +
    spacing +
    (hasTask ? `[ ]${taskSpacing}` : "");

  return {
    value:
      value.slice(0, start) +
      newline +
      continuation +
      value.slice(end),
    caret: start + newline.length + continuation.length,
  };
}
