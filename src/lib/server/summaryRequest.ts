// Request body parser for POST /api/ai/summary. Pure function: validates and
// coerces untrusted JSON into SummaryAiRequest, returning either a typed value
// or an AI error code/message.

import { AI_LIMITS, type SummaryAiItem, type SummaryAiRequest } from "@/lib/ai/contract";
import { cleanSingleLine, invalidInput, isRecord, type ParseResult } from "./aiRequests";

const MAX_ID_CHARS = 120;
const MAX_TITLE_CHARS = 200;

/** Parses POST /api/ai/summary input. Unusable entries are skipped and extra ones cut. */
export function parseSummaryRequest(raw: unknown): ParseResult<SummaryAiRequest> {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");
  const items: SummaryAiItem[] = [];
  for (const entry of Array.isArray(raw.items) ? raw.items : []) {
    if (items.length >= AI_LIMITS.summaryMaxItems) break;
    if (!isRecord(entry) || typeof entry.description !== "string") continue;
    const id = cleanSingleLine(entry.id, MAX_ID_CHARS);
    const title = cleanSingleLine(entry.title, MAX_TITLE_CHARS);
    const description = entry.description.trim().slice(0, AI_LIMITS.summaryMaxChars);
    if (!id || !title || !description) continue;
    items.push({ id, title, description });
  }
  if (items.length === 0) return invalidInput("items must include at least one valid entry");
  return { value: { items } };
}
