import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiSemesterContext, ChatMessage, RuleAiResult } from "@/lib/ai/contract";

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
import { POST as rulePOST } from "./route";

const chatJsonMock = chatJson as unknown as ReturnType<typeof vi.fn>;
const requireAiUserMock = requireAiUser as unknown as ReturnType<typeof vi.fn>;

const SEM: AiSemesterContext = {
  name: "AY26/27 Sem 2",
  school: "NUS",
  startDate: "2027-01-11",
  teachingWeeks: 13,
  recessAfterWeek: 6,
  hasReadingWeek: true,
  examWeeks: 2,
};

const RULE_BODY = {
  text: "prep for CS2040S tutorials the night before",
  modules: [{ code: "CS2040S", name: "Data Structures and Algorithms" }],
  classSlots: [
    {
      moduleCode: "CS2040S",
      lessonType: "Tutorial",
      day: 2,
      start: "10:00",
      end: "11:00",
      weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    },
  ],
  semester: SEM,
};

const RULE_RESULT: RuleAiResult = {
  moduleCode: "CS2040S",
  titleTemplate: "{code} Tutorial {week} prep",
  kind: "tutorial",
  priority: 3,
  notes: "",
  weeks: null,
  dueTime: null,
  schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: -1 },
};

function postRequest(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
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

interface RuleCall {
  model: string;
  messages: ChatMessage[];
  reasoningEffort?: string;
  maxTokens?: number;
  timeoutMs?: number;
  validate: (raw: unknown) => RuleAiResult | string;
}

beforeEach(() => {
  vi.resetAllMocks();
  requireAiUserMock.mockResolvedValue({ uid: "uid-1" });
});

describe("POST /api/ai/rule", () => {
  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await rulePOST(postRequest("/api/ai/rule", RULE_BODY));
    expect(response).toBe(denied);
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for a bad body", async () => {
    const response = await rulePOST(postRequest("/api/ai/rule", { text: "" }));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input when the semester is missing", async () => {
    const body = { ...RULE_BODY, semester: undefined };
    const response = await rulePOST(postRequest("/api/ai/rule", body));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await rulePOST(postRequest("/api/ai/rule", "{not json"));
    expect(response.status).toBe(400);
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
  });

  it("returns 413 too_large when the text exceeds the limit", async () => {
    const body = { ...RULE_BODY, text: "a".repeat(501) };
    const response = await rulePOST(postRequest("/api/ai/rule", body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 413 too_large when the raw body exceeds 50_000 bytes", async () => {
    const body = { ...RULE_BODY, padding: "x".repeat(50_500) };
    const response = await rulePOST(postRequest("/api/ai/rule", body));
    expect(response.status).toBe(413);
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns the result and calls the rule model with reasoningEffort none", async () => {
    chatJsonMock.mockResolvedValue(RULE_RESULT);

    const response = await rulePOST(postRequest("/api/ai/rule", RULE_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual({ result: RULE_RESULT });

    expect(chatJsonMock).toHaveBeenCalledTimes(1);
    const opts = chatJsonMock.mock.calls[0][0] as RuleCall;
    expect(opts.model).toBe("rule");
    expect(opts.reasoningEffort).toBe("none");
    expect(opts.maxTokens).toBe(2500);
    expect(opts.timeoutMs).toBe(45_000);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1]).toEqual({ role: "user", content: RULE_BODY.text });

    // The route passes the request's module codes to the result validator.
    expect(
      opts.validate({
        moduleCode: "cs2040s",
        titleTemplate: "{code} Tutorial {week} prep",
        kind: "tutorial",
        priority: 2,
        notes: "",
        weeks: null,
        dueTime: null,
        schedule: { type: "relativeToClass", lessonType: "tut", offsetDays: -1 },
      }),
    ).toMatchObject({
      moduleCode: "CS2040S",
      schedule: { type: "relativeToClass", lessonType: "Tutorial", offsetDays: -1 },
    });
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatJsonMock.mockRejectedValue(new AiUnavailableError("gateway down", 502));

    const response = await rulePOST(postRequest("/api/ai/rule", RULE_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});
