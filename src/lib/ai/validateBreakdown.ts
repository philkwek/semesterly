// Output validator for the task breakdown feature: coerce model JSON into the
// shared BreakdownResponse contract, rejecting only hopeless input. Pure;
// imports only types and constants.

import type { BreakdownResponse, BreakdownStep } from "@/lib/ai/contract";

const MAX_STEP_TITLE_CHARS = 80;
const MAX_BREAKDOWN_STEPS = 6;
const MIN_BREAKDOWN_STEPS = 2;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanStepTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_STEP_TITLE_CHARS).trim();
}

function parseEffortShare(value: unknown): number {
  let n: number;
  if (typeof value === "number") {
    n = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return 1;
    n = Number(trimmed);
  } else {
    return 1;
  }
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * Validates a breakdown model reply: accepts { steps: [...] } or a bare array.
 * Drops steps without a title, coerces fields, caps at 6 steps and requires at
 * least 2 valid steps.
 */
export function validateBreakdownResponse(raw: unknown): BreakdownResponse | string {
  let rawSteps: unknown[];
  if (Array.isArray(raw)) {
    rawSteps = raw;
  } else if (isRecord(raw) && Array.isArray(raw.steps)) {
    rawSteps = raw.steps;
  } else {
    return 'Breakdown response must be {"steps":[...]} or an array';
  }

  const steps: BreakdownStep[] = [];
  for (const candidate of rawSteps) {
    if (steps.length >= MAX_BREAKDOWN_STEPS) break;
    if (!isRecord(candidate)) continue;
    const title = cleanStepTitle(candidate.title);
    if (!title) continue;
    steps.push({ title, effortShare: parseEffortShare(candidate.effortShare) });
  }

  if (steps.length < MIN_BREAKDOWN_STEPS) {
    return `Breakdown must have at least ${MIN_BREAKDOWN_STEPS} steps`;
  }
  return { steps };
}
