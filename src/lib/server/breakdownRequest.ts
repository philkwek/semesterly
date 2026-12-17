// Request body parser for POST /api/ai/breakdown. Pure function: validates and
// coerces untrusted JSON into BreakdownRequest, returning either a typed value
// or an AI error code/message.

import type { AiErrorCode, BreakdownRequest } from "@/lib/ai/contract";
import { AI_LIMITS } from "@/lib/ai/contract";
import { TASK_KINDS, type TaskKind } from "@/lib/types";

const MAX_TITLE_CHARS = 200;

export type BreakdownParseResult =
  | { value: BreakdownRequest }
  | { error: AiErrorCode; message: string };

function invalidInput(message: string): BreakdownParseResult {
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

/** Parses POST /api/ai/breakdown input. */
export function parseBreakdownRequest(raw: unknown): BreakdownParseResult {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");

  if (typeof raw.title !== "string") return invalidInput("title must be a string");
  const title = raw.title.trim();
  if (!title) return invalidInput("title must not be blank");
  if (title.length > MAX_TITLE_CHARS) {
    return invalidInput(`title must be at most ${MAX_TITLE_CHARS} characters`);
  }

  let notes: string;
  if (raw.notes === undefined || raw.notes === null) {
    notes = "";
  } else if (typeof raw.notes === "string") {
    notes = raw.notes.slice(0, AI_LIMITS.breakdownNotesMaxChars);
  } else {
    return invalidInput("notes must be a string");
  }

  const kindRaw = typeof raw.kind === "string" ? raw.kind.trim() : "";
  if (!(TASK_KINDS as string[]).includes(kindRaw)) {
    return invalidInput(`kind must be one of ${TASK_KINDS.join(", ")}`);
  }
  const kind = kindRaw as TaskKind;

  let moduleCode: string | null;
  if (raw.moduleCode === undefined || raw.moduleCode === null) {
    moduleCode = null;
  } else if (typeof raw.moduleCode === "string") {
    const trimmed = raw.moduleCode.trim();
    moduleCode = trimmed.length > 0 ? trimmed : null;
  } else {
    return invalidInput("moduleCode must be a string or null");
  }

  const due = parseDateTime(raw.due);
  if (!due) return invalidInput("due must be a parseable date-time string");

  const now = parseDateTime(raw.now);
  if (!now) return invalidInput("now must be a parseable date-time string");

  const existingSteps = Array.isArray(raw.existingSteps)
    ? raw.existingSteps
        .filter((step): step is string => typeof step === "string" && step.trim() !== "")
        .slice(0, 20)
        .map((step) => step.trim().slice(0, 120))
    : [];

  return { value: { title, notes, kind, moduleCode, due, now, existingSteps } };
}
