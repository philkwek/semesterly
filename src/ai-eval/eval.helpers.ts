// Shared helpers for the live AI eval harness: timing, compact tables, fixture
// discovery and soft assertions. Never logs API keys or full prompts.

import { expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { AiSemesterContext } from "@/lib/ai/contract";

/** Shared NUS semester used by the eval cases. */
export const NUS_EVAL_SEMESTER: AiSemesterContext = {
  name: "AY26/27 Sem 2",
  school: "NUS",
  startDate: "2027-01-11",
  teachingWeeks: 13,
  recessAfterWeek: 6,
  hasReadingWeek: true,
  examWeeks: 2,
};

/** Fixed "now" for quick-add eval cases. */
export const EVAL_NOW = "2027-01-15T10:00:00+08:00";

/** User-facing local date corresponding to EVAL_NOW. */
export const EVAL_TODAY = "2027-01-15";

export interface EvalRow {
  name: string;
  ms: number;
  pass: boolean;
  note: string;
}

function truncate(text: string, max: number): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  return singleLine.length <= max ? singleLine : `${singleLine.slice(0, max - 1)}…`;
}

function pad(value: string, width: number, alignRight = false): string {
  const clipped = value.length > width ? value.slice(0, width) : value;
  return alignRight ? clipped.padStart(width) : clipped.padEnd(width);
}

/** Accumulates rows and prints a compact table once at the end of a suite. */
export class EvalTable {
  private readonly rows: EvalRow[] = [];

  constructor(private readonly title: string) {}

  add(name: string, ms: number, pass: boolean, note = ""): void {
    this.rows.push({ name, ms, pass, note });
  }

  print(): void {
    if (this.rows.length === 0) return;
    const nameWidth = Math.min(
      44,
      Math.max(18, ...this.rows.map((row) => row.name.length)),
    );
    console.log(`\n[eval] ${this.title}`);
    console.log(
      `${pad("case", nameWidth)} ${pad("ms", 8, true)} ${pad("result", 6)} note`,
    );
    for (const row of this.rows) {
      const result = row.pass ? "pass" : "FAIL";
      console.log(
        `${pad(row.name, nameWidth)} ${pad(row.ms.toFixed(0), 8, true)} ${pad(result, 6)} ${truncate(row.note, 80)}`,
      );
    }
  }
}

/** Records a soft assertion failure and keeps running the remaining checks. */
export function softCheck(issues: string[], condition: boolean, message: string): void {
  if (!condition) issues.push(message);
  expect.soft(condition, message).toBe(true);
}

/** Turns collected issues into a short table note. */
export function issuesNote(issues: string[]): string {
  return issues.length > 0 ? issues.join("; ") : "ok";
}

/** Prefixes a note with a slow flag when a call exceeds the threshold. */
export function withSlowFlag(note: string, ms: number, thresholdMs: number): string {
  return ms > thresholdMs ? `SLOW(>${thresholdMs}ms) ${note}` : note;
}

/** Median of the given values (0 when empty). */
export function percentile50(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/** Directory for manual fixtures that are never committed to the repo. */
export function privateFixturesDir(): string {
  return path.join(process.cwd(), "fixtures", "private");
}

/** Full paths of private fixtures with one of the given file extensions. */
export function listPrivateFiles(extensions: string[]): string[] {
  const dir = privateFixturesDir();
  if (!existsSync(dir)) return [];
  const wanted = new Set(extensions.map((ext) => ext.toLowerCase()));
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries
    .filter((name) => !name.startsWith("."))
    .filter((name) => wanted.has(path.extname(name).slice(1).toLowerCase()))
    .sort()
    .map((name) => path.join(dir, name));
}

/** Path to the committed fictional sample outline fixture. */
export function sampleOutlinePath(): string {
  return path.join(process.cwd(), "src", "ai-eval", "fixtures", "sample-outline.txt");
}

/** Reads a text fixture as UTF-8. */
export function readTextFixture(filePath: string): string {
  return readFileSync(filePath, "utf8");
}

/** MIME type for a supported page image fixture. */
export function imageMimeType(filePath: string): string {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  return ext === "png" ? "image/png" : "image/jpeg";
}

/** Builds a data: URL for a local image fixture. */
export function imageDataUrl(filePath: string): string {
  const base64 = readFileSync(filePath).toString("base64");
  return `data:${imageMimeType(filePath)};base64,${base64}`;
}
