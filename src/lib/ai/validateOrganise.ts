// Output validator for note organisation: checks that the model changed only
// structure, not words, and kept fenced code blocks intact. Pure.

import type { OrganiseRequest, OrganiseResponse } from "@/lib/ai/contract";
import { noteWordDiff } from "./noteWords";
import { isRecord } from "./validate";

const MAX_ERROR_WORDS = 20;

const WORD_ERROR_PREFIX =
  "The reply changed the note's words. You must keep every word of the note exactly as written, the same number of times, without adding, removing, replacing, correcting or translating any word. The only exception is new headings. ";
const CODE_ERROR =
  "A fenced code block in the reply does not contain the original code unchanged. Keep every code block exactly as it was in the note, with the same lines, spaces, symbols and line breaks. ";

function formatWords(words: string[]): string {
  return words
    .slice(0, MAX_ERROR_WORDS)
    .map((word) => JSON.stringify(word))
    .join(", ");
}

function wordsError(removed: string[], added: string[]): string {
  const parts: string[] = [];
  if (removed.length > 0) parts.push(`Removed: ${formatWords(removed)}.`);
  if (added.length > 0) parts.push(`Added: ${formatWords(added)}.`);
  const detail = parts.join(" ");
  return `${WORD_ERROR_PREFIX}${detail}${detail ? " " : ""}Every word must match the note`;
}

function fencedCodeBlocks(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  let open: { char: string; length: number; lines: string[] } | null = null;

  for (const line of lines) {
    const match = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!open) {
      if (match) {
        open = { char: match[1][0], length: match[1].length, lines: [] };
      }
      continue;
    }
    if (
      match &&
      match[1][0] === open.char &&
      match[1].length >= open.length &&
      match[2].trim() === ""
    ) {
      blocks.push(open.lines.join("\n"));
      open = null;
      continue;
    }
    open.lines.push(line);
  }
  if (open) blocks.push(open.lines.join("\n"));
  return blocks;
}

/**
 * Validates an organise-note model reply. Returns an error string when the
 * markdown is missing or blank, when any word differs from the note, or when
 * a fenced code block's content is not present unchanged in the reply.
 */
export function validateOrganiseResponse(
  raw: unknown,
  req: OrganiseRequest,
): OrganiseResponse | string {
  if (!isRecord(raw) || typeof raw.markdown !== "string") {
    return 'Organise response must be {"markdown":"..."}';
  }
  const markdown = raw.markdown;
  if (markdown.trim() === "") {
    return "Organise response markdown must not be blank";
  }

  const diff = noteWordDiff(req.body, markdown);
  if (diff.added.length > 0 || diff.removed.length > 0) {
    return wordsError(diff.removed, diff.added);
  }

  const reply = markdown.replace(/\r\n?/g, "\n");
  for (const block of fencedCodeBlocks(req.body)) {
    if (!reply.includes(block)) return CODE_ERROR;
  }

  return { markdown };
}
