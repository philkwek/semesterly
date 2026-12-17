// Output validator for the announcement watcher: coerce model JSON into the
// shared AnnouncementAiResponse contract, dropping unusable changes. Pure;
// imports only types, constants and the shared DateRef validator.

import type { AnnouncementAiResponse, AnnouncementChange } from "@/lib/ai/contract";
import { TASK_KINDS, type TaskKind } from "@/lib/types";
import { validateDateRef } from "./validate";

const MAX_CHANGES = 5;
const MAX_TITLE_CHARS = 80;
const MAX_REASON_CHARS = 80;
const MAX_QUOTE_CHARS = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxChars: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxChars).trim();
}

function cleanTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_TITLE_CHARS).trim();
}

function normaliseKind(value: unknown): TaskKind {
  if (typeof value === "string") {
    const lowered = value.trim().toLowerCase();
    if ((TASK_KINDS as string[]).includes(lowered)) return lowered as TaskKind;
  }
  return "todo";
}

function parseChange(
  candidate: unknown,
  allowedTaskIds: Set<string>,
): AnnouncementChange | null {
  if (!isRecord(candidate)) return null;

  if (candidate.type === "update") {
    if (typeof candidate.taskId !== "string") return null;
    const taskId = candidate.taskId.trim();
    if (!allowedTaskIds.has(taskId)) return null;
    const newDate = validateDateRef(candidate.newDate);
    if (newDate.type === "unknown") return null;
    return {
      type: "update",
      taskId,
      newDate,
      reason: cleanText(candidate.reason, MAX_REASON_CHARS),
      quote: cleanText(candidate.quote, MAX_QUOTE_CHARS),
    };
  }

  if (candidate.type === "create") {
    const title = cleanTitle(candidate.title);
    if (!title) return null;
    const date = validateDateRef(candidate.date);
    if (date.type === "unknown") return null;
    return {
      type: "create",
      title,
      kind: normaliseKind(candidate.kind),
      date,
      quote: cleanText(candidate.quote, MAX_QUOTE_CHARS),
    };
  }

  return null;
}

/**
 * Validates an announcement-watcher model reply: accepts { changes: [...] }
 * or a bare array. Drops unusable changes and updates targeting unknown task
 * ids, coerces fields and caps the result at 5 changes. Missing changes count
 * as an empty list.
 */
export function validateAnnouncementResponse(
  raw: unknown,
  allowedTaskIds: Set<string>,
): AnnouncementAiResponse | string {
  let rawChanges: unknown[];
  if (Array.isArray(raw)) {
    rawChanges = raw;
  } else if (isRecord(raw)) {
    if (raw.changes === undefined) {
      rawChanges = [];
    } else if (Array.isArray(raw.changes)) {
      rawChanges = raw.changes;
    } else {
      return 'Announcement response must be {"changes":[...]}';
    }
  } else {
    return 'Announcement response must be {"changes":[...]} or an array';
  }

  const changes: AnnouncementChange[] = [];
  for (const candidate of rawChanges) {
    if (changes.length >= MAX_CHANGES) break;
    const change = parseChange(candidate, allowedTaskIds);
    if (change) changes.push(change);
  }
  return { changes };
}
