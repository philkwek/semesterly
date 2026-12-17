// Request body parser for POST /api/ai/announcement. Pure function: validates
// and coerces untrusted JSON into AnnouncementAiRequest, returning either a
// typed value or an AI error code/message.

import type {
  AnnouncementAiRequest,
  AnnouncementTaskContext,
} from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import { TASK_KINDS, type TaskKind } from "@/lib/types";
import { parseSemesterContext, type ParseResult } from "./aiRequests";

export type AnnouncementParseResult = ParseResult<AnnouncementAiRequest>;

function invalidInput(message: string): AnnouncementParseResult {
  return { error: "invalid_input", message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDateTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || Number.isNaN(Date.parse(trimmed))) return null;
  return trimmed;
}

function parseTasks(raw: unknown): AnnouncementTaskContext[] {
  if (!Array.isArray(raw)) return [];
  const tasks: AnnouncementTaskContext[] = [];
  for (const entry of raw) {
    if (tasks.length >= AI_LIMITS.announcementMaxTasks) break;
    if (!isRecord(entry)) continue;
    if (typeof entry.id !== "string" || typeof entry.title !== "string") continue;
    const id = entry.id.trim();
    if (!id) continue;
    const title = entry.title.trim();
    if (!title) continue;
    const kindRaw = typeof entry.kind === "string" ? entry.kind.trim() : "";
    if (!(TASK_KINDS as string[]).includes(kindRaw)) continue;
    let due: string | null;
    if (entry.due === undefined || entry.due === null) {
      due = null;
    } else {
      const parsedDue = parseDateTime(entry.due);
      if (!parsedDue) continue;
      due = parsedDue;
    }
    tasks.push({ id, title, kind: kindRaw as TaskKind, due });
  }
  return tasks;
}

/** Parses POST /api/ai/announcement input. */
export function parseAnnouncementRequest(raw: unknown): AnnouncementParseResult {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");

  if (!isRecord(raw.announcement)) {
    return invalidInput("announcement must be a JSON object");
  }
  const announcementRaw = raw.announcement;

  if (typeof announcementRaw.title !== "string") {
    return invalidInput("announcement.title must be a string");
  }
  const title = announcementRaw.title.trim();
  if (!title) return invalidInput("announcement.title must not be blank");

  if (typeof announcementRaw.message !== "string") {
    return invalidInput("announcement.message must be a string");
  }
  const message = announcementRaw.message.slice(0, AI_LIMITS.announcementMaxChars);

  const postedAt = parseDateTime(announcementRaw.postedAt);
  if (!postedAt) {
    return invalidInput("announcement.postedAt must be a parseable date-time string");
  }

  let moduleCode: string | null;
  if (raw.moduleCode === undefined || raw.moduleCode === null) {
    moduleCode = null;
  } else if (typeof raw.moduleCode === "string") {
    const trimmed = raw.moduleCode.trim();
    moduleCode = trimmed.length > 0 ? trimmed : null;
  } else {
    return invalidInput("moduleCode must be a string or null");
  }

  const now = parseDateTime(raw.now);
  if (!now) return invalidInput("now must be a parseable date-time string");

  return {
    value: {
      announcement: { title, message, postedAt },
      moduleCode,
      tasks: parseTasks(raw.tasks),
      semester: parseSemesterContext(raw.semester),
      now,
    },
  };
}
