import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BreakdownResponse, ChatMessage } from "@/lib/ai/contract";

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
import { POST as breakdownPOST } from "./route";

const chatJsonMock = chatJson as unknown as ReturnType<typeof vi.fn>;
const requireAiUserMock = requireAiUser as unknown as ReturnType<typeof vi.fn>;

const BREAKDOWN_BODY = {
  title: "CS2040S Problem Set 3",
  notes: "Implement a balanced BST and write a report.",
  kind: "assignment",
  moduleCode: "CS2040S",
  due: "2027-02-11T23:59:00+08:00",
  now: "2027-01-15T14:03:00+08:00",
};

const BREAKDOWN_RESPONSE: BreakdownResponse = {
  steps: [
    { title: "Plan the solution", effortShare: 1 },
    { title: "Implement the BST", effortShare: 3 },
    { title: "Submit the report", effortShare: 1 },
  ],
};

interface BreakdownCall {
  model: string;
  messages: ChatMessage[];
  reasoningEffort?: string;
  maxTokens?: number;
  timeoutMs?: number;
  validate: (raw: unknown) => BreakdownResponse | string;
}

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/ai/breakdown", {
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

describe("POST /api/ai/breakdown", () => {
  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await breakdownPOST(postRequest(BREAKDOWN_BODY));
    expect(response).toBe(denied);
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for a bad body", async () => {
    const response = await breakdownPOST(postRequest({ title: "" }));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await breakdownPOST(postRequest("{not json"));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 413 too_large when the raw body exceeds 30_000 bytes", async () => {
    const body = { ...BREAKDOWN_BODY, padding: "x".repeat(35_000) };
    const response = await breakdownPOST(postRequest(body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns the steps and calls the text model with reasoningEffort none", async () => {
    chatJsonMock.mockResolvedValue(BREAKDOWN_RESPONSE);

    const response = await breakdownPOST(postRequest(BREAKDOWN_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual(BREAKDOWN_RESPONSE);

    expect(chatJsonMock).toHaveBeenCalledTimes(1);
    const opts = chatJsonMock.mock.calls[0][0] as BreakdownCall;
    expect(opts.model).toBe("text");
    expect(opts.reasoningEffort).toBe("none");
    expect(opts.maxTokens).toBe(600);
    expect(opts.timeoutMs).toBe(30_000);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1].role).toBe("user");
    expect(opts.messages[1].content).toContain(BREAKDOWN_BODY.title);
    expect(opts.messages[1].content).toContain(BREAKDOWN_BODY.due);
    expect(opts.messages[1].content).toContain(BREAKDOWN_BODY.notes);

    expect(
      opts.validate({
        steps: [
          { title: " Plan ", effortShare: "2" },
          { title: "Submit", effortShare: 1 },
        ],
      }),
    ).toEqual({
      steps: [
        { title: "Plan", effortShare: 2 },
        { title: "Submit", effortShare: 1 },
      ],
    });
    expect(typeof opts.validate({ steps: [] })).toBe("string");
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatJsonMock.mockRejectedValue(new AiUnavailableError("gateway down", 502));

    const response = await breakdownPOST(postRequest(BREAKDOWN_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});
