import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ChatMessage,
  SimilarAiResponse,
} from "@/lib/ai/contract";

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
import { POST as similarPOST } from "./route";

const chatJsonMock = chatJson as unknown as ReturnType<typeof vi.fn>;
const requireAiUserMock = requireAiUser as unknown as ReturnType<typeof vi.fn>;

const SIMILAR_BODY = {
  moduleCode: "CS2040S",
  items: [
    {
      id: "item-1",
      title: "Graph algorithms homework",
      kind: "assignment",
      due: "2027-02-19T23:59:00+08:00",
    },
  ],
  tasks: [
    {
      id: "task-1",
      title: "PS3: Dijkstra",
      kind: "assignment",
      due: "2027-02-19T23:59:00+08:00",
    },
  ],
};

const SIMILAR_RESPONSE: SimilarAiResponse = {
  matches: [{ itemId: "item-1", taskId: "task-1" }],
};

interface SimilarCall {
  model: string;
  messages: ChatMessage[];
  reasoningEffort?: string;
  maxTokens?: number;
  timeoutMs?: number;
  validate: (raw: unknown) => SimilarAiResponse | string;
}

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/ai/similar", {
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

describe("POST /api/ai/similar", () => {
  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await similarPOST(postRequest(SIMILAR_BODY));
    expect(response).toBe(denied);
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for a bad body", async () => {
    const response = await similarPOST(postRequest({ items: [], tasks: [] }));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await similarPOST(postRequest("{not json"));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 413 too_large when the raw body exceeds 80_000 bytes", async () => {
    const body = { ...SIMILAR_BODY, padding: "x".repeat(85_000) };
    const response = await similarPOST(postRequest(body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns the matches and calls the fast model with reasoningEffort low", async () => {
    chatJsonMock.mockResolvedValue(SIMILAR_RESPONSE);

    const response = await similarPOST(postRequest(SIMILAR_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual(SIMILAR_RESPONSE);

    expect(chatJsonMock).toHaveBeenCalledTimes(1);
    const opts = chatJsonMock.mock.calls[0][0] as SimilarCall;
    expect(opts.model).toBe("fast");
    expect(opts.reasoningEffort).toBe("low");
    expect(opts.maxTokens).toBe(1500);
    expect(opts.timeoutMs).toBe(30_000);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1].role).toBe("user");
    const user = opts.messages[1].content as string;
    expect(user).toContain("i1 | Graph algorithms homework | assignment");
    expect(user).toContain("t1 | PS3: Dijkstra | assignment");
    expect(user).not.toContain("item-1");
    expect(user).not.toContain("task-1");

    // The route passes the request to the validator: labels map back to real
    // ids, and a duplicate item entry is dropped.
    expect(
      opts.validate({
        matches: [
          { item: "i1", task: "t1" },
          { item: "i1", task: "t1" },
        ],
      }),
    ).toEqual({ matches: [{ itemId: "item-1", taskId: "task-1" }] });
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatJsonMock.mockRejectedValue(new AiUnavailableError("gateway down", 502));

    const response = await similarPOST(postRequest(SIMILAR_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});
