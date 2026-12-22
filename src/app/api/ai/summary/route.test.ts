import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import type { ChatMessage, SummaryAiResponse } from "@/lib/ai/contract";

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
import { POST as summaryPOST } from "./route";

const chatJsonMock = chatJson as unknown as ReturnType<typeof vi.fn>;
const requireAiUserMock = requireAiUser as unknown as ReturnType<typeof vi.fn>;

const SUMMARY_BODY = {
  items: [
    {
      id: "item-1",
      title: "Problem Set 1",
      description: "Solve all questions and show your working.",
    },
  ],
};

const SUMMARY_RESPONSE: SummaryAiResponse = {
  summaries: [{ itemId: "item-1", points: ["Solve all questions"] }],
};

interface SummaryCall {
  model: string;
  messages: ChatMessage[];
  reasoningEffort?: string;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  validate: (raw: unknown) => SummaryAiResponse | string;
}

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/ai/summary", {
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

describe("POST /api/ai/summary", () => {
  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await summaryPOST(postRequest(SUMMARY_BODY));
    expect(response).toBe(denied);
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for a bad body", async () => {
    const response = await summaryPOST(postRequest({ items: [] }));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await summaryPOST(postRequest("{not json"));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 413 too_large when the raw body exceeds 420_000 bytes", async () => {
    const body = { ...SUMMARY_BODY, padding: "x".repeat(425_000) };
    const response = await summaryPOST(postRequest(body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("accepts one non-Latin description at the ceiling", async () => {
    chatJsonMock.mockResolvedValue(SUMMARY_RESPONSE);
    const description = "\u6f22".repeat(AI_LIMITS.summaryMaxChars);
    const body = { items: [{ ...SUMMARY_BODY.items[0], description }] };
    const response = await summaryPOST(postRequest(body));
    expect(response.status).toBe(200);
  });

  it("returns the summaries and calls the fast model with the exact options", async () => {
    chatJsonMock.mockResolvedValue(SUMMARY_RESPONSE);

    const response = await summaryPOST(postRequest(SUMMARY_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual(SUMMARY_RESPONSE);

    expect(chatJsonMock).toHaveBeenCalledTimes(1);
    const opts = chatJsonMock.mock.calls[0][0] as SummaryCall;
    expect(opts.model).toBe("fast");
    expect(opts.reasoningEffort).toBe("low");
    expect(opts.maxTokens).toBe(3000);
    expect(opts.timeoutMs).toBe(55_000);
    expect(opts.signal).toBeInstanceOf(AbortSignal);
    expect(opts.messages).toHaveLength(2);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1].role).toBe("user");
    const user = opts.messages[1].content as string;
    expect(user).toContain("[i1] Problem Set 1");
    expect(user).toContain(SUMMARY_BODY.items[0].description);
    expect(user).not.toContain("item-1");

    // The route passes the request to the validator: labels map back to real
    // ids, while repeats and unknown labels are dropped.
    expect(
      opts.validate({
        summaries: [
          { item: "i1", points: ["Solve all questions"] },
          { item: "i1", points: ["Again"] },
          { item: "i9", points: ["Unknown"] },
        ],
      }),
    ).toEqual({ summaries: [{ itemId: "item-1", points: ["Solve all questions"] }] });
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatJsonMock.mockRejectedValue(new AiUnavailableError("gateway down", 502));

    const response = await summaryPOST(postRequest(SUMMARY_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});
