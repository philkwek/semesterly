// Server-side LLM client for the SoCLaaS OpenAI-compatible gateway.
// Reads config from process.env lazily so the API key stays on the server and
// never appears in errors or logs.

import type { ChatMessage } from "@/lib/ai/contract";

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  textModel: string;
  visionModel: string;
  /** Low-latency model for interactive calls (quick add). */
  fastModel: string;
  /** Model for turning plain-English automations into rule drafts. */
  ruleModel: string;
}

export type LlmModelKind = "text" | "vision" | "fast" | "rule";

export type LlmReasoningEffort = "none" | "low" | "high";

export interface LlmOptions {
  model: LlmModelKind;
  messages: ChatMessage[];
  reasoningEffort?: LlmReasoningEffort;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  config?: LlmConfig;
  fetchImpl?: typeof fetch;
}

export interface ChatJsonOptions<T> extends LlmOptions {
  validate: (raw: unknown) => T | string;
}

const DEFAULT_BASE_URL = "https://soclaas-api.comp.nus.edu.sg/v1";
const DEFAULT_TEXT_MODEL = "deepseek-v4.1-flash";
const DEFAULT_VISION_MODEL = "qwen3-vl:32b";
const DEFAULT_FAST_MODEL = "inkling2:mini";
const DEFAULT_RULE_MODEL = "qwen4:35b";
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_TOKENS = 2048;

/** Error thrown when the gateway is not configured or fails after retries. */
export class AiUnavailableError extends Error {
  status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "AiUnavailableError";
    this.status = status;
  }
}

/** Env map used for config; accepts process.env or a plain test object. */
export type LlmEnv = Record<string, string | undefined>;

/** Reads gateway config from the given env; null when the API key is empty. */
export function getLlmConfig(env: LlmEnv = process.env): LlmConfig | null {
  const apiKey = env.SOCLAAS_API_KEY?.trim();
  if (!apiKey) return null;

  const baseUrl = (env.SOCLAAS_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const textModel = env.SOCLAAS_MODEL?.trim() || DEFAULT_TEXT_MODEL;
  const visionModel = env.SOCLAAS_VISION_MODEL?.trim() || DEFAULT_VISION_MODEL;
  const fastModel = env.SOCLAAS_FAST_MODEL?.trim() || DEFAULT_FAST_MODEL;
  const ruleModel = env.SOCLAAS_RULE_MODEL?.trim() || DEFAULT_RULE_MODEL;
  return { baseUrl, apiKey, textModel, visionModel, fastModel, ruleModel };
}

/** True when a SoCLaaS API key is configured on the server. */
export function isAiConfigured(env: LlmEnv = process.env): boolean {
  return getLlmConfig(env) !== null;
}

interface ChatCompletionResponse {
  choices?: { message?: { content?: unknown } }[];
}

interface AttemptOutcome {
  ok: boolean;
  content?: string;
  retry: boolean;
  status: number | null;
  /** Why a 200 response was unusable (for logs). */
  reason?: string;
}

type ExtraBody = Record<string, unknown>;

function modelIdFor(config: LlmConfig, model: LlmModelKind): string {
  if (model === "vision") return config.visionModel;
  if (model === "fast") return config.fastModel;
  if (model === "rule") return config.ruleModel;
  return config.textModel;
}

function buildPayload(
  config: LlmConfig,
  model: LlmModelKind,
  opts: LlmOptions,
  extra: ExtraBody,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model: modelIdFor(config, model),
    messages: opts.messages,
    temperature: 0,
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    stream: false,
    ...extra,
  };
  // The vision model has no reasoning; text and fast models accept reasoning_effort.
  if (model !== "vision" && opts.reasoningEffort) {
    payload.reasoning_effort = opts.reasoningEffort;
  }
  return payload;
}

function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onTimeout: () => void,
  externalSignal?: AbortSignal,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new Error("Request timed out"));
    }, timeoutMs);
    if (externalSignal) {
      onAbort = () => reject(new Error("Request aborted"));
      if (externalSignal.aborted) {
        onAbort();
      } else {
        externalSignal.addEventListener("abort", onAbort, { once: true });
      }
    }
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
    if (externalSignal && onAbort) {
      externalSignal.removeEventListener("abort", onAbort);
    }
  });
}

async function attemptCompletion(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<AttemptOutcome> {
  if (externalSignal?.aborted || timeoutMs <= 0) {
    return { ok: false, retry: false, status: null, reason: "aborted" };
  }

  const controller = new AbortController();
  let timedOut = false;
  const start = Date.now();
  const signal = externalSignal
    ? AbortSignal.any([controller.signal, externalSignal])
    : controller.signal;

  let res: Response;
  try {
    res = await raceWithTimeout(
      fetchImpl(url, { ...init, signal }),
      timeoutMs,
      () => {
        timedOut = true;
        controller.abort();
      },
      externalSignal,
    );
  } catch {
    return { ok: false, retry: !externalSignal?.aborted, status: null };
  }

  if (!res.ok) {
    void res.body?.cancel();
    // Only 5xx responses are retried; 4xx is final.
    return { ok: false, retry: res.status >= 500, status: res.status };
  }

  const remaining = timeoutMs - (Date.now() - start);
  if (remaining <= 0) {
    controller.abort();
    return { ok: false, retry: true, status: null };
  }

  let data: unknown;
  try {
    data = await raceWithTimeout(
      res.json(),
      remaining,
      () => {
        timedOut = true;
        controller.abort();
      },
      externalSignal,
    );
  } catch {
    if (externalSignal?.aborted) {
      return { ok: false, retry: false, status: res.status, reason: "aborted" };
    }
    // The gateway occasionally answers 200 with an unreadable or error body
    // (upstream hiccup), or stalls mid-body until timed out: retry once.
    return {
      ok: false,
      retry: true,
      status: timedOut ? null : res.status,
      reason: timedOut ? undefined : "unreadable_body",
    };
  }
  const content = (data as ChatCompletionResponse | null)?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim() === "") {
    return { ok: false, retry: true, status: res.status, reason: "empty_content" };
  }
  return { ok: true, content: content.trim(), retry: false, status: res.status };
}

function fail(
  config: LlmConfig,
  model: LlmModelKind,
  status: number | null,
  reason?: string,
): never {
  const modelId = modelIdFor(config, model);
  // Never log the request body or the API key.
  // Plain string: Next's dev log file drops object arguments.
  console.error(
    `[ai] gateway error status=${status ?? "none"} model=${modelId} reason=${reason ?? "-"}`,
  );
  const suffix = status === null ? "network error or timeout" : `HTTP ${status}`;
  throw new AiUnavailableError(`AI gateway request failed (${suffix})`, status);
}

async function completeRaw(
  opts: LlmOptions,
  extra: ExtraBody,
  deadline: number,
): Promise<string> {
  const config = opts.config ?? getLlmConfig();
  if (!config) {
    throw new AiUnavailableError("AI is not configured", null);
  }

  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = `${config.baseUrl}/chat/completions`;
  const payload = buildPayload(config, opts.model, opts, extra);
  const init: RequestInit = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  };

  const remainingForFirst = deadline - Date.now();
  const firstBudget = Math.max(1, Math.floor(remainingForFirst * 0.6));
  const first = await attemptCompletion(
    fetchImpl,
    url,
    init,
    firstBudget,
    opts.signal,
  );
  if (first.ok) return first.content ?? "";

  if (first.retry && !opts.signal?.aborted) {
    const remaining = deadline - Date.now();
    if (remaining > 0) {
      const second = await attemptCompletion(
        fetchImpl,
        url,
        init,
        remaining,
        opts.signal,
      );
      if (second.ok) return second.content ?? "";
      fail(config, opts.model, second.status, second.reason);
    }
  }
  fail(config, opts.model, first.status, first.reason);
}

/** Extracts the JSON payload from fences and surrounding prose. */
function extractJsonText(raw: string): string {
  const startBrace = raw.indexOf("{");
  const startBracket = raw.indexOf("[");
  if (startBrace === -1 && startBracket === -1) return raw.trim();

  let start: number;
  let end: number;
  if (startBrace !== -1 && (startBracket === -1 || startBrace < startBracket)) {
    start = startBrace;
    end = raw.lastIndexOf("}");
  } else {
    start = startBracket;
    end = raw.lastIndexOf("]");
  }
  if (end < start) return raw.trim();
  return raw.slice(start, end + 1);
}

function parseAndValidate<T>(
  content: string,
  validate: (raw: unknown) => T | string,
): { ok: true; value: T } | { ok: false; error: string } {
  const candidate = extractJsonText(content);
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid JSON";
    return { ok: false, error: message };
  }

  try {
    const result = validate(parsed);
    if (typeof result === "string") {
      return { ok: false, error: result };
    }
    return { ok: true, value: result };
  } catch (error) {
    const message = error instanceof Error ? error.message : "validation failed";
    return { ok: false, error: message };
  }
}

/** Sends a chat completion request and returns the trimmed text reply. */
export async function chatText(opts: LlmOptions): Promise<string> {
  const deadline = Date.now() + (opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  return completeRaw(opts, {}, deadline);
}

/** Sends a JSON-mode request, parses and validates it, retrying once on bad output. */
export async function chatJson<T>(opts: ChatJsonOptions<T>): Promise<T> {
  const deadline = Date.now() + (opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const extra: ExtraBody = { response_format: { type: "json_object" } };
  const firstRaw = await completeRaw(opts, extra, deadline);
  const first = parseAndValidate(firstRaw, opts.validate);
  if (first.ok) return first.value;

  const remaining = deadline - Date.now();
  const config = opts.config ?? getLlmConfig();
  if (remaining > 0 && !opts.signal?.aborted) {
    const retryMessages: ChatMessage[] = [
      ...opts.messages,
      { role: "assistant", content: firstRaw },
      {
        role: "user",
        content: `That reply was invalid (${first.error}). Reply with only the corrected JSON.`,
      },
    ];
    const secondRaw = await completeRaw(
      { ...opts, messages: retryMessages },
      extra,
      deadline,
    );
    const second = parseAndValidate(secondRaw, opts.validate);
    if (second.ok) return second.value;

    if (config) {
      const detail = typeof second.error === "string" ? second.error.slice(0, 120) : "invalid";
      console.error(
        `[ai] invalid model output model=${modelIdFor(config, opts.model)} reason=${detail}`,
      );
    }
    throw new AiUnavailableError("AI returned an invalid response", null);
  }

  if (config) {
    const detail = typeof first.error === "string" ? first.error.slice(0, 120) : "invalid";
    console.error(
      `[ai] invalid model output model=${modelIdFor(config, opts.model)} reason=${detail}`,
    );
  }
  throw new AiUnavailableError("AI returned an invalid response", null);
}
