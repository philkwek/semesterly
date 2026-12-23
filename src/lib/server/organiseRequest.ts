// Request body parser for POST /api/ai/organise. Pure function: validates and
// coerces untrusted JSON into OrganiseRequest, returning either a typed value
// or an AI error code/message.

import { AI_LIMITS, type OrganiseRequest } from "@/lib/ai/contract";
import {
  cleanSingleLine,
  invalidInput,
  isRecord,
  tooLarge,
  type ParseResult,
} from "./aiRequests";

const MAX_TITLE_CHARS = 200;

/** Parses POST /api/ai/organise input. The body is kept exactly as sent. */
export function parseOrganiseRequest(raw: unknown): ParseResult<OrganiseRequest> {
  if (!isRecord(raw)) return invalidInput("Request body must be a JSON object");

  if (typeof raw.title !== "string") return invalidInput("title must be a string");
  const title = cleanSingleLine(raw.title, MAX_TITLE_CHARS) ?? "";

  if (typeof raw.body !== "string") return invalidInput("body must be a string");
  if (raw.body.trim() === "") return invalidInput("body must not be blank");
  if (raw.body.length > AI_LIMITS.organiseMaxChars) {
    return tooLarge(`body must be at most ${AI_LIMITS.organiseMaxChars} characters`);
  }

  return { value: { title, body: raw.body } };
}
