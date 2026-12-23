import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AiSemesterContext,
  ChatMessage,
  OutlineResponse,
  QuickAddAiResult,
} from "@/lib/ai/contract";

vi.mock("@/lib/server/llm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/llm")>();
  return {
    ...actual,
    chatJson: vi.fn(),
    chatText: vi.fn(),
    isAiConfigured: vi.fn(() => true),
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
import { AiUnavailableError, chatJson, chatText, isAiConfigured } from "@/lib/server/llm";
import { handwritingMessages, transcribeMessages } from "@/lib/server/aiPrompts";
import { POST as outlinePOST } from "./outline/route";
import { POST as quickAddPOST } from "./quickadd/route";
import { GET as statusGET } from "./status/route";
import { POST as transcribePOST } from "./transcribe/route";

const chatJsonMock = chatJson as unknown as ReturnType<typeof vi.fn>;
const chatTextMock = chatText as unknown as ReturnType<typeof vi.fn>;
const isAiConfiguredMock = isAiConfigured as unknown as ReturnType<typeof vi.fn>;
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

const QUICK_ADD_BODY = {
  text: "CS2040S PS3 due fri 2359",
  modules: [{ code: "CS2040S", name: "Data Structures and Algorithms" }],
  semester: SEM,
  now: "2027-01-15T14:03:00+08:00",
};

const QUICK_ADD_RESULT: QuickAddAiResult = {
  title: "PS3",
  moduleCode: "CS2040S",
  kind: "assignment",
  priority: 3,
  date: { type: "teachingWeek", week: 4, day: 5, time: "23:59" },
};

const TRANSCRIBE_BODY = {
  image: "data:image/jpeg;base64,AAAA",
  pageNumber: 3,
};

const OUTLINE_BODY = {
  moduleCode: "CS2040S",
  moduleName: "Data Structures and Algorithms",
  semester: SEM,
  today: "2027-01-15",
  text: "Assignment 1 (15%) due Week 4 Friday 2359.",
};

const OUTLINE_RESPONSE: OutlineResponse = {
  items: [
    {
      title: "Assignment 1",
      kind: "assignment",
      weightPercent: 15,
      date: { type: "teachingWeek", week: 4, day: 5, time: "23:59" },
      sourceQuote: "Assignment 1 (15%) due Week 4 Friday 2359",
    },
  ],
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

beforeEach(() => {
  vi.resetAllMocks();
  requireAiUserMock.mockResolvedValue({ uid: "uid-1" });
});

interface QuickAddCall {
  model: string;
  messages: ChatMessage[];
  reasoningEffort?: string;
  maxTokens?: number;
  timeoutMs?: number;
  validate: (raw: unknown) => QuickAddAiResult | string;
}

interface OutlineCall {
  model: string;
  messages: ChatMessage[];
  reasoningEffort?: string;
  maxTokens?: number;
  timeoutMs?: number;
  validate: (raw: unknown) => OutlineResponse | string;
}

interface TranscribeCall {
  model: string;
  messages: ChatMessage[];
  maxTokens?: number;
  timeoutMs?: number;
}

describe("POST /api/ai/quickadd", () => {
  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await quickAddPOST(postRequest("/api/ai/quickadd", QUICK_ADD_BODY));
    expect(response).toBe(denied);
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for a bad body", async () => {
    const response = await quickAddPOST(postRequest("/api/ai/quickadd", { text: "" }));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await quickAddPOST(postRequest("/api/ai/quickadd", "{not json"));
    expect(response.status).toBe(400);
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
  });

  it("returns 413 too_large when the text exceeds the limit", async () => {
    const body = { ...QUICK_ADD_BODY, text: "a".repeat(501) };
    const response = await quickAddPOST(postRequest("/api/ai/quickadd", body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 413 too_large when the raw body exceeds 20_000 bytes", async () => {
    const body = { ...QUICK_ADD_BODY, padding: "x".repeat(25_000) };
    const response = await quickAddPOST(postRequest("/api/ai/quickadd", body));
    expect(response.status).toBe(413);
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns the result and calls the fast model with reasoningEffort low", async () => {
    chatJsonMock.mockResolvedValue(QUICK_ADD_RESULT);

    const response = await quickAddPOST(postRequest("/api/ai/quickadd", QUICK_ADD_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual({ result: QUICK_ADD_RESULT });

    expect(chatJsonMock).toHaveBeenCalledTimes(1);
    const opts = chatJsonMock.mock.calls[0][0] as QuickAddCall;
    expect(opts.model).toBe("fast");
    expect(opts.reasoningEffort).toBe("low");
    expect(opts.maxTokens).toBe(400);
    expect(opts.timeoutMs).toBe(15_000);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1]).toEqual({ role: "user", content: QUICK_ADD_BODY.text });

    // The route passes the request's module codes to the result validator.
    expect(
      opts.validate({
        title: "PS3",
        moduleCode: "cs2040s",
        kind: "assignment",
        priority: 2,
        date: { type: "relative", days: 1 },
      }),
    ).toMatchObject({ moduleCode: "CS2040S" });
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatJsonMock.mockRejectedValue(new AiUnavailableError("gateway down", 502));

    const response = await quickAddPOST(postRequest("/api/ai/quickadd", QUICK_ADD_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});

describe("POST /api/ai/transcribe", () => {
  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await transcribePOST(postRequest("/api/ai/transcribe", TRANSCRIBE_BODY));
    expect(response).toBe(denied);
    expect(chatTextMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for a bad body", async () => {
    const response = await transcribePOST(
      postRequest("/api/ai/transcribe", { image: "not-an-image", pageNumber: 1 }),
    );
    expect(response.status).toBe(400);
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatTextMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for an unknown source", async () => {
    for (const source of ["slides", "", null, 1]) {
      const response = await transcribePOST(
        postRequest("/api/ai/transcribe", { ...TRANSCRIBE_BODY, source }),
      );
      expect(response.status).toBe(400);
      expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    }
    expect(chatTextMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await transcribePOST(postRequest("/api/ai/transcribe", "nope"));
    expect(response.status).toBe(400);
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
  });

  it("returns 413 too_large when the decoded image exceeds the byte limit", async () => {
    const body = {
      image: "data:image/png;base64," + "A".repeat(1_333_335),
      pageNumber: 1,
    };
    const response = await transcribePOST(postRequest("/api/ai/transcribe", body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatTextMock).not.toHaveBeenCalled();
  });

  it("returns the transcription and uses the vision model", async () => {
    chatTextMock.mockResolvedValue("```markdown\n# Week 1\n```");

    const response = await transcribePOST(postRequest("/api/ai/transcribe", TRANSCRIBE_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual({ pageNumber: 3, markdown: "# Week 1" });

    expect(chatTextMock).toHaveBeenCalledTimes(1);
    const opts = chatTextMock.mock.calls[0][0] as TranscribeCall;
    expect(opts.model).toBe("vision");
    expect(opts.maxTokens).toBe(4000);
    expect(opts.timeoutMs).toBe(55_000);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1].content).toEqual([
      { type: "text", text: "Page 3" },
      { type: "image_url", image_url: { url: TRANSCRIBE_BODY.image } },
    ]);
  });

  it("uses the outline prompt when the source is absent or outline", async () => {
    chatTextMock.mockResolvedValue("# Week 1");

    for (const body of [TRANSCRIBE_BODY, { ...TRANSCRIBE_BODY, source: "outline" }]) {
      chatTextMock.mockClear();
      const response = await transcribePOST(postRequest("/api/ai/transcribe", body));
      expect(response.status).toBe(200);
      const opts = chatTextMock.mock.calls[0][0] as TranscribeCall;
      expect(opts.messages).toEqual(transcribeMessages(TRANSCRIBE_BODY.image, 3));
    }
  });

  it("uses the handwriting prompt when the source is handwriting", async () => {
    chatTextMock.mockResolvedValue("# Notes");

    const response = await transcribePOST(
      postRequest("/api/ai/transcribe", { ...TRANSCRIBE_BODY, source: "handwriting" }),
    );
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({ pageNumber: 3, markdown: "# Notes" });

    const opts = chatTextMock.mock.calls[0][0] as TranscribeCall;
    expect(opts.model).toBe("vision");
    expect(opts.maxTokens).toBe(4000);
    expect(opts.timeoutMs).toBe(55_000);
    expect(opts.messages).toEqual(handwritingMessages(TRANSCRIBE_BODY.image, 3));
  });

  it("accepts an empty transcription", async () => {
    chatTextMock.mockResolvedValue("");

    const response = await transcribePOST(postRequest("/api/ai/transcribe", TRANSCRIBE_BODY));
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({ pageNumber: 3, markdown: "" });
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatTextMock.mockRejectedValue(new AiUnavailableError("gateway down", 503));

    const response = await transcribePOST(postRequest("/api/ai/transcribe", TRANSCRIBE_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});

describe("POST /api/ai/outline", () => {
  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await outlinePOST(postRequest("/api/ai/outline", OUTLINE_BODY));
    expect(response).toBe(denied);
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input when the semester is missing", async () => {
    const { semester: _semester, ...body } = OUTLINE_BODY;
    const response = await outlinePOST(postRequest("/api/ai/outline", body));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await outlinePOST(postRequest("/api/ai/outline", "{oops"));
    expect(response.status).toBe(400);
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
  });

  it("returns 413 too_large when the outline text exceeds the limit", async () => {
    const body = { ...OUTLINE_BODY, text: "a".repeat(150_001) };
    const response = await outlinePOST(postRequest("/api/ai/outline", body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns the extracted items and calls the text model with reasoningEffort none", async () => {
    chatJsonMock.mockResolvedValue(OUTLINE_RESPONSE);

    const response = await outlinePOST(postRequest("/api/ai/outline", OUTLINE_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual(OUTLINE_RESPONSE);

    expect(chatJsonMock).toHaveBeenCalledTimes(1);
    const opts = chatJsonMock.mock.calls[0][0] as OutlineCall;
    expect(opts.model).toBe("text");
    expect(opts.reasoningEffort).toBe("none");
    expect(opts.maxTokens).toBe(8000);
    expect(opts.timeoutMs).toBe(55_000);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1]).toEqual({ role: "user", content: OUTLINE_BODY.text });
    expect(opts.validate({ items: [] })).toEqual({ items: [] });
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatJsonMock.mockRejectedValue(new AiUnavailableError("gateway down", null));

    const response = await outlinePOST(postRequest("/api/ai/outline", OUTLINE_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});

describe("GET /api/ai/status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isAiConfiguredMock.mockReturnValue(true);
    requireAiUserMock.mockResolvedValue({ uid: "user-1" });
  });

  it("returns available: false immediately when AI is not configured", async () => {
    isAiConfiguredMock.mockReturnValue(false);
    const response = await statusGET(new Request("http://localhost:3000/api/ai/status"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual({ available: false });
    expect(requireAiUserMock).not.toHaveBeenCalled();
  });

  it("returns available: true when configured and allowlisted", async () => {
    const response = await statusGET(new Request("http://localhost:3000/api/ai/status"));
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({ available: true });
  });

  it("returns available: false when requireAiUser rejects", async () => {
    requireAiUserMock.mockResolvedValue(Response.json({ error: "forbidden" }, { status: 403 }));
    const response = await statusGET(new Request("http://localhost:3000/api/ai/status"));
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({ available: false });
  });
});

describe("GET /api/ai/status during a sign-in outage", () => {
  it("passes the 503 through instead of reporting unavailable", async () => {
    isAiConfiguredMock.mockReturnValue(true);
    requireAiUserMock.mockResolvedValue(new Response("{}", { status: 503 }));
    const response = await statusGET(new Request("http://localhost/api/ai/status"));
    expect(response.status).toBe(503);
  });
});
