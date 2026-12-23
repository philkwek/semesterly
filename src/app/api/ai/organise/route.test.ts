import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { ChatMessage, OrganiseResponse } from "@/lib/ai/contract";

vi.mock("@/lib/server/llm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/llm")>();
  return {
    ...actual,
    chatJson: vi.fn(),
    chatText: vi.fn(),
  };
});

vi.mock("@/lib/server/aiGuard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/aiGuard")>();
  return {
    ...actual,
    requireAiUser: vi.fn(),
  };
});

import { requireAiUser } from "@/lib/server/aiGuard";
import { AiUnavailableError, chatJson } from "@/lib/server/llm";
import { maxDuration, POST as organisePOST } from "./route";

const chatJsonMock = chatJson as unknown as ReturnType<typeof vi.fn>;
const requireAiUserMock = requireAiUser as unknown as ReturnType<typeof vi.fn>;

const ORGANISE_BODY = {
  title: "Heap basics",
  body: "heap operations: push, pop\nuse a heap to sort",
};

const ORGANISE_RESPONSE: OrganiseResponse = {
  markdown: "## Heap basics\n- heap operations: push, pop\n- use a heap to sort",
};

interface OrganiseCall {
  model: string;
  messages: ChatMessage[];
  reasoningEffort?: string;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  validate: (raw: unknown) => OrganiseResponse | string;
}

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/ai/organise", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

function unauthorizedResponse(): Response {
  return Response.json(
    { error: "unauthorized", message: "Sign in to use AI assist" },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  requireAiUserMock.mockResolvedValue({ uid: "uid-1" });
});

describe("POST /api/ai/organise", () => {
  it("uses a 60 second route limit", () => {
    expect(maxDuration).toBe(60);
  });

  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await organisePOST(postRequest(ORGANISE_BODY));
    expect(response).toBe(denied);
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for a bad body", async () => {
    const response = await organisePOST(postRequest({ title: "Title", body: "" }));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await organisePOST(postRequest("{not json"));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 413 too_large when the raw body exceeds 80_000 bytes", async () => {
    const body = { ...ORGANISE_BODY, padding: "x".repeat(85_000) };
    const response = await organisePOST(postRequest(body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("accepts a body at the character ceiling", async () => {
    chatJsonMock.mockResolvedValue(ORGANISE_RESPONSE);
    const body = {
      title: "Title",
      body: "\u6f22".repeat(AI_LIMITS.organiseMaxChars),
    };
    const response = await organisePOST(postRequest(body));
    expect(response.status).toBe(200);
  });

  it("returns the markdown and calls the text model with exact options", async () => {
    chatJsonMock.mockResolvedValue(ORGANISE_RESPONSE);

    const response = await organisePOST(postRequest(ORGANISE_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual(ORGANISE_RESPONSE);

    expect(chatJsonMock).toHaveBeenCalledTimes(1);
    const opts = chatJsonMock.mock.calls[0][0] as OrganiseCall;
    expect(opts.model).toBe("text");
    expect(opts.reasoningEffort).toBe("none");
    expect(opts.maxTokens).toBe(10_000);
    expect(opts.timeoutMs).toBe(55_000);
    expect(opts.signal).toBeInstanceOf(AbortSignal);
    expect(opts.messages).toHaveLength(2);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1].role).toBe("user");
    const user = opts.messages[1].content as string;
    expect(user).toBe(`Title: ${ORGANISE_BODY.title}\n"""\n${ORGANISE_BODY.body}\n"""`);

    expect(opts.validate(ORGANISE_RESPONSE)).toEqual(ORGANISE_RESPONSE);
    expect(typeof opts.validate({ markdown: "heap operations: push, pop\nuse a heap to sort extra" })).toBe(
      "string",
    );
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatJsonMock.mockRejectedValue(new AiUnavailableError("gateway down", 502));

    const response = await organisePOST(postRequest(ORGANISE_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});
