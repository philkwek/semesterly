// Output validator for Canvas description summaries: maps the model's i* labels
// back to real ids and cleans the points. Pure.

import type { SummaryAiRequest, SummaryAiResponse } from "@/lib/ai/contract";
import { isRecord } from "./validate";

const MAX_POINTS = 6;
const MAX_POINT_CHARS = 240;

function cleanPoint(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:[-*•]|\d+[.)])\s+/, "")
    .slice(0, MAX_POINT_CHARS)
    .trim();
}

/** Validates a summary reply. Unknown labels, repeats and malformed entries are dropped. */
export function validateSummaryResponse(
  raw: unknown,
  req: SummaryAiRequest,
): SummaryAiResponse | string {
  const list = isRecord(raw) ? raw.summaries : raw;
  if (!Array.isArray(list)) return 'Summary response must be {"summaries":[...]}';

  const idByLabel = new Map(req.items.map((item, index) => [`i${index + 1}`, item.id]));
  const summaries: SummaryAiResponse["summaries"] = [];
  for (const entry of list) {
    if (!isRecord(entry) || typeof entry.item !== "string" || !Array.isArray(entry.points)) {
      continue;
    }
    const label = entry.item.trim();
    const itemId = idByLabel.get(label);
    if (itemId === undefined) continue;
    idByLabel.delete(label);
    const points = entry.points.map(cleanPoint).filter(Boolean).slice(0, MAX_POINTS);
    summaries.push({ itemId, points });
  }
  if (summaries.length === 0) return "Summary response must include at least one item";
  return { summaries };
}
