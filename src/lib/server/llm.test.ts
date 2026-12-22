import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/ai/contract";
import {
  AiUnavailableError,
  chatJson,
  chatText,
  getLlmConfig,
  isAiConfigured,
  type LlmConfig,
  type LlmOptions,
} from "./llm";

const CONFIG: LlmConfig = {
  baseUrl: "https://gateway.test/v1",
  apiKey: "secret-test-key",
  textModel: "deepseek-v4.1-flash",
  fastModel: "inkling2:mini",
  ruleModel: "qwen4:35b",
  visionModel: "qwen3-vl:32b",
};

const MESSAGES: ChatMessage[] = [
  { role: "system", content: "Be helpful." },
  { role: "user", content: "Hi" },
];

interface RecordedCall {
  url: string;
  init: RequestInit | undefined;
}

function makeFetch(
  handler: (url: string, init: RequestInit | undefined, callIndex: number) => Response | Promise<Response>,
): { fetchImpl: typeof fetch; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const rawUrl =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url: rawUrl, init });
    return handler(rawUrl, init, calls.length - 1);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

function jsonResponse(
  body: unknown,
  options: { status?: number } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: options.status ?? 200,
    headers: { "content-type": "application/json" },
  });
}

function completion(content: string, status = 200): Response {
  return jsonResponse({ choices: [{ message: { role: "assistant", content } }] }, { status });
}

async function captureError(promise: Promise<unknown>): Promise<AiUnavailableError> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AiUnavailableError);
  return caught as AiUnavailableError;
}

function baseOpts(overrides: Partial<LlmOptions> = {}): LlmOptions {
  return {
    model: "text",
    messages: MESSAGES,
    config: CONFIG,
    ...overrides,
  };
}

describe("getLlmConfig / isAiConfigured", () => {
  it("returns null when the API key is missing or empty", () => {
    expect(getLlmConfig({})).toBeNull();
    expect(getLlmConfig({ SOCLAAS_API_KEY: "" })).toBeNull();
    expect(getLlmConfig({ SOCLAAS_API_KEY: "   " })).toBeNull();
    expect(isAiConfigured({})).toBe(false);
  });

  it("applies defaults and tolerates a trailing slash on the base URL", () => {
    expect(getLlmConfig({ SOCLAAS_API_KEY: "k" })).toEqual({
      baseUrl: "https://soclaas-api.comp.nus.edu.sg/v1",
      apiKey: "k",
      textModel: "deepseek-v4.1-flash",
      visionModel: "qwen3-vl:32b",
      fastModel: "inkling2:mini",
      ruleModel: "qwen4:35b",
    });
    expect(
      getLlmConfig({
        SOCLAAS_API_KEY: "k",
        SOCLAAS_BASE_URL: "https://example.test/v1///",
        SOCLAAS_MODEL: "custom-text",
        SOCLAAS_VISION_MODEL: "custom-vision",
        SOCLAAS_FAST_MODEL: "custom-fast",
        SOCLAAS_RULE_MODEL: "custom-rule",
      }),
    ).toEqual({
      baseUrl: "https://example.test/v1",
      apiKey: "k",
      textModel: "custom-text",
      visionModel: "custom-vision",
      fastModel: "custom-fast",
      ruleModel: "custom-rule",
    });
    expect(isAiConfigured({ SOCLAAS_API_KEY: "k" })).toBe(true);
  });
});

describe("chatText", () => {
  it("posts the expected request and returns trimmed content", async () => {
    const { fetchImpl, calls } = makeFetch(() => completion("  hello there \n"));
    const reply = await chatText(baseOpts({ fetchImpl, maxTokens: 321 }));

    expect(reply).toBe("hello there");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://gateway.test/v1/chat/completions");
    expect(calls[0].init?.method).toBe("POST");
    const headers = new Headers(calls[0].init?.headers);
    expect(headers.get("authorization")).toBe("Bearer secret-test-key");
    expect(headers.get("content-type")).toBe("application/json");
    const body = JSON.parse(calls[0].init?.body as string) as Record<string, unknown>;
    expect(body).toEqual({
      model: "deepseek-v4.1-flash",
      messages: MESSAGES,
      temperature: 0,
      max_tokens: 321,
      stream: false,
    });
  });

  it("sends reasoning_effort for the text model only, never for vision", async () => {
    const first = makeFetch(() => completion("ok"));
    await chatText(baseOpts({ fetchImpl: first.fetchImpl, reasoningEffort: "low" }));
    const textBody = JSON.parse(first.calls[0].init?.body as string) as Record<string, unknown>;
    expect(textBody.reasoning_effort).toBe("low");

    const second = makeFetch(() => completion("ok"));
    await chatText(
      baseOpts({
        model: "vision",
        fetchImpl: second.fetchImpl,
        reasoningEffort: "high",
      }),
    );
    const visionBody = JSON.parse(second.calls[0].init?.body as string) as Record<string, unknown>;
    expect(visionBody.model).toBe("qwen3-vl:32b");
    expect(visionBody.reasoning_effort).toBeUndefined();
  });

  it("retries once on 500 and succeeds", async () => {
    const { fetchImpl, calls } = makeFetch((_url, _init, index) =>
      index === 0 ? new Response("{}", { status: 500 }) : completion("recovered"),
    );
    const reply = await chatText(baseOpts({ fetchImpl }));
    expect(reply).toBe("recovered");
    expect(calls).toHaveLength(2);
  });

  it("does not retry 401 or 429", async () => {
    for (const status of [401, 429]) {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { fetchImpl, calls } = makeFetch(() => new Response("{}", { status }));
      const error = await captureError(chatText(baseOpts({ fetchImpl })));
      expect(error.status).toBe(status);
      expect(calls).toHaveLength(1);
      spy.mockRestore();
    }
  });

  it("gives the first attempt the whole time budget", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetchImpl, calls } = makeFetch(
      () => new Promise<Response>((resolve) => setTimeout(() => resolve(completion("slow")), 45_000)),
    );
    const reply = chatText(baseOpts({ fetchImpl, timeoutMs: 55_000 })).catch(() => "failed");
    await vi.advanceTimersByTimeAsync(55_000);
    expect(await reply).toBe("slow");
    expect(calls).toHaveLength(1);
    spy.mockRestore();
    vi.useRealTimers();
  });

  it("does not retry a timeout that used the whole budget", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetchImpl, calls } = makeFetch(() => new Promise<Response>(() => {}));
    const error = captureError(chatText(baseOpts({ fetchImpl, timeoutMs: 50 })));
    await vi.advanceTimersByTimeAsync(50);
    expect((await error).status).toBeNull();
    expect(calls).toHaveLength(1);
    spy.mockRestore();
    vi.useRealTimers();
  });

  it("never leaks the API key in thrown errors or console.error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetchImpl } = makeFetch(() => {
      throw new Error(`socket hang up ${CONFIG.apiKey}`);
    });
    const error = await captureError(chatText(baseOpts({ fetchImpl })));
    expect(error.message).not.toContain(CONFIG.apiKey);
    expect(spy).toHaveBeenCalled();
    for (const call of spy.mock.calls) {
      expect(JSON.stringify(call)).not.toContain(CONFIG.apiKey);
    }
    spy.mockRestore();
  });
});

describe("chatJson", () => {
  it("parses fenced and prose-wrapped JSON", async () => {
    const { fetchImpl, calls } = makeFetch(() =>
      completion('Sure! Here you go:\n```json\n{"answer": 42}\n```\nHope this helps.'),
    );
    const result = await chatJson({
      ...baseOpts({ fetchImpl }),
      validate: (raw) => raw as { answer: number },
    });
    expect(result).toEqual({ answer: 42 });
    expect(calls).toHaveLength(1);
    const body = JSON.parse(calls[0].init?.body as string) as Record<string, unknown>;
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("retries once when the first reply is invalid JSON", async () => {
    const { fetchImpl, calls } = makeFetch((_url, _init, index) =>
      index === 0 ? completion("not json at all") : completion('{"ok": true}'),
    );
    const result = await chatJson({
      ...baseOpts({ fetchImpl }),
      validate: (raw) => raw as { ok: boolean },
    });
    expect(result).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
    const retryBody = JSON.parse(calls[1].init?.body as string) as {
      messages: ChatMessage[];
    };
    expect(retryBody.messages).toHaveLength(MESSAGES.length + 2);
    expect(retryBody.messages[MESSAGES.length]).toEqual({
      role: "assistant",
      content: "not json at all",
    });
    const correction = retryBody.messages[MESSAGES.length + 1];
    expect(correction.role).toBe("user");
    expect(correction.content).toContain("That reply was invalid");
    expect(correction.content).toContain("Reply with only the corrected JSON.");
  });

  it("retries once when validate returns an error string", async () => {
    const validate = (raw: unknown): { n: number } | string => {
      const value = (raw as { n?: unknown }).n;
      return typeof value === "number" && value > 0 ? { n: value } : "n must be positive";
    };
    const { fetchImpl, calls } = makeFetch((_url, _init, index) =>
      index === 0 ? completion('{"n": 0}') : completion('{"n": 5}'),
    );
    const result = await chatJson({ ...baseOpts({ fetchImpl }), validate });
    expect(result).toEqual({ n: 5 });
    expect(calls).toHaveLength(2);
    const retryBody = JSON.parse(calls[1].init?.body as string) as {
      messages: ChatMessage[];
    };
    const correction = retryBody.messages[MESSAGES.length + 1];
    expect(String(correction.content)).toContain("n must be positive");
  });

  it("throws AiUnavailableError after two bad replies", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetchImpl, calls } = makeFetch(() => completion("still bad"));
    const error = await captureError(
      chatJson({
        ...baseOpts({ fetchImpl }),
        validate: (raw) => raw as { ok: boolean },
      }),
    );
    expect(error.status).toBeNull();
    expect(calls).toHaveLength(2);
    spy.mockRestore();
  });

  it("retries once on empty content and unreadable 200 body", async () => {
    const emptyFetch = makeFetch((_u, _i, idx) =>
      idx === 0
        ? new Response(JSON.stringify({ choices: [{ message: { content: "  " } }] }), { status: 200 })
        : completion("recovered"),
    );
    expect(await chatText(baseOpts({ fetchImpl: emptyFetch.fetchImpl }))).toBe("recovered");
    expect(emptyFetch.calls).toHaveLength(2);

    const badBodyFetch = makeFetch((_u, _i, idx) =>
      idx === 0 ? new Response("not json", { status: 200 }) : completion("ok"),
    );
    expect(await chatText(baseOpts({ fetchImpl: badBodyFetch.fetchImpl }))).toBe("ok");
    expect(badBodyFetch.calls).toHaveLength(2);
  });

  it("stops immediately when the caller AbortSignal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetchImpl, calls } = makeFetch(() => completion("hi"));
    const error = await captureError(chatText(baseOpts({ fetchImpl, signal: controller.signal })));
    expect(error.status).toBeNull();
    expect(calls).toHaveLength(0);
    spy.mockRestore();
  });
});
