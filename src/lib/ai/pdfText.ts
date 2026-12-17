// Pure PDF text helpers shared by the browser-side PDF loader and tests.
// No pdfjs-dist or DOM dependencies; safe to run in node.

import { AI_LIMITS } from "@/lib/ai/contract";

/** Count non-whitespace characters in `text`. */
export function countMeaningfulChars(text: string): number {
  return text.replace(/\s/g, "").length;
}

/** A text layer with at least 100 non-whitespace chars is usable; scanned pages have ~0. */
export function hasUsableTextLayer(text: string): boolean {
  return countMeaningfulChars(text) >= 100;
}

const RELEVANCE_PATTERN =
  /%|assessment|assignment|deadline|due|submission|submit|quiz|exam|midterm|mid-term|project|presentation|grading|weightage|\bweek\s*\d/i;

/** True when the page text mentions assessment-like terms (grading, deadlines, weeks). */
export function isLikelyRelevant(text: string): boolean {
  return RELEVANCE_PATTERN.test(text);
}

export interface PdfPageText {
  pageNumber: number;
  text: string;
}

/**
 * Join page texts in page order with "--- Page N ---" headers, trimmed and
 * truncated to `maxChars`. `truncated` is true when content was cut.
 */
export function joinPages(
  pages: { pageNumber: number; text: string }[],
  maxChars: number = AI_LIMITS.outlineMaxChars,
): { text: string; truncated: boolean } {
  const full = [...pages]
    .sort((a, b) => a.pageNumber - b.pageNumber)
    .map((page) => `--- Page ${page.pageNumber} ---\n${page.text.trim()}`)
    .join("\n\n")
    .trim();
  const limit = Math.max(0, maxChars);
  if (full.length <= limit) return { text: full, truncated: false };
  return { text: full.slice(0, limit), truncated: true };
}
