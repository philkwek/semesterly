// Request body parser for POST /api/ai/similar. Pure function: validates and
// coerces untrusted JSON into SimilarAiRequest, returning either a typed value
// or an AI error code/message.

import type { AnnouncementTaskContext, SimilarAiRequest } from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import { TASK_KINDS, type TaskKind } from "@/lib/types";
import {
  cleanSingleLine,
  invalidInput,
  isIsoDateTime,
  isRecord,
  MAX_MODULE_FIELD_CHARS,
  type ParseResult,
} from "./aiRequests";

type SimilarParseResult = ParseResult<SimilarAiRequest>;

const MAX_ENTRY_ID_CHARS = 120;
const MAX_ENTRY_TITLE_CHARS = 200;

function parseEntries(raw: unknown, max: number): AnnouncementTaskContext[] {
  if (!Array.isArray(raw)) return [];
  const entries: AnnouncementTaskContext[] = [];
  for (const entry of raw) {
    if (entries.length >= max) break;
    if (!isRecord(entry)) continue;
    if (typeof entry.id !== "string" || typeof entry.title !== "string") continue;
    const id = cleanSingleLine(entry.id, MAX_ENTRY_ID_CHARS);
    if (!id) continue;
    const title = cleanSingleLine(entry.title, MAX_ENTRY_TITLE_CHARS);
    if (!title) continue;
    const kindRaw = typeof entry.kind === "string" ? entry.kind.trim() : "";
    if (!(TASK_KINDS as string[]).includes(kindRaw)) continue;
    let due: string | null;
    if (entry.due === undefined || entry.due === null) {
      due = null;
    } else {
      const parsedDue = isIsoDateTime(entry.due);
      if (!parsedDue) continue;
      due = parsedDue;
    }
    entries.push({ id, title, kind: kindRaw as TaskKind, due });
  }
  return entries;
}

/** Parses POST /api/ai/similar input. */
export function parseSimilarRequest(raw: unknown): SimilarParseResult {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");

  let moduleCode: string | null;
  if (raw.moduleCode === undefined || raw.moduleCode === null) {
    moduleCode = null;
  } else if (typeof raw.moduleCode === "string") {
    moduleCode = cleanSingleLine(raw.moduleCode, MAX_MODULE_FIELD_CHARS);
  } else {
    return invalidInput("moduleCode must be a string or null");
  }

  const items = parseEntries(raw.items, AI_LIMITS.similarMaxItems);
  if (items.length === 0) return invalidInput("items must include at least one valid entry");
  const tasks = parseEntries(raw.tasks, AI_LIMITS.similarMaxTasks);
  if (tasks.length === 0) return invalidInput("tasks must include at least one valid entry");

  return { value: { moduleCode, items, tasks } };
}
