import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AiSemesterContext,
  AnnouncementAiResponse,
  ChatMessage,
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
import { POST as announcementPOST } from "./route";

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

const ANNOUNCEMENT_BODY = {
  announcement: {
    title: "Lab 4 deadline change",
    message: "The Lab 4 deadline is moved to 18 Feb 23:59.",
    postedAt: "2027-02-01T10:00:00+08:00",
  },
  moduleCode: "CS2040S",
  tasks: [
    {
      id: "task-1",
      title: "CS2040S Lab 4: BSTs",
      kind: "lab",
      due: "2027-02-11T23:59:00+08:00",
    },
  ],
  semester: SEM,
  now: "2027-02-01T12:00:00+08:00",
};

const ANNOUNCEMENT_RESPONSE: AnnouncementAiResponse = {
  changes: [
    {
      type: "update",
      taskId: "task-1",
      newDate: { type: "absolute", date: "2027-02-18", time: "23:59" },
      reason: "Deadline extended",
      quote: "The Lab 4 deadline is moved to 18 Feb 23:59.",
    },
  ],
};

interface AnnouncementCall {
  model: string;
  messages: ChatMessage[];
  reasoningEffort?: string;
  maxTokens?: number;
  timeoutMs?: number;
  validate: (raw: unknown) => AnnouncementAiResponse | string;
}

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/ai/announcement", {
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

describe("POST /api/ai/announcement", () => {
  it("returns the auth response untouched when unauthorized", async () => {
    const denied = unauthorizedResponse();
    requireAiUserMock.mockResolvedValue(denied);

    const response = await announcementPOST(postRequest(ANNOUNCEMENT_BODY));
    expect(response).toBe(denied);
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for a bad body", async () => {
    const response = await announcementPOST(postRequest({ announcement: {} }));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 400 invalid_input for malformed JSON", async () => {
    const response = await announcementPOST(postRequest("{not json"));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns 413 too_large when the raw body exceeds 40_000 bytes", async () => {
    const body = { ...ANNOUNCEMENT_BODY, padding: "x".repeat(45_000) };
    const response = await announcementPOST(postRequest(body));
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "too_large" });
    expect(chatJsonMock).not.toHaveBeenCalled();
  });

  it("returns the changes and calls the fast model with reasoningEffort low", async () => {
    chatJsonMock.mockResolvedValue(ANNOUNCEMENT_RESPONSE);

    const response = await announcementPOST(postRequest(ANNOUNCEMENT_BODY));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual(ANNOUNCEMENT_RESPONSE);

    expect(chatJsonMock).toHaveBeenCalledTimes(1);
    const opts = chatJsonMock.mock.calls[0][0] as AnnouncementCall;
    expect(opts.model).toBe("fast");
    expect(opts.reasoningEffort).toBe("low");
    expect(opts.maxTokens).toBe(1500);
    expect(opts.timeoutMs).toBe(30_000);
    expect(opts.messages[0].role).toBe("system");
    expect(opts.messages[1].role).toBe("user");
    expect(opts.messages[1].content).toContain(ANNOUNCEMENT_BODY.announcement.title);
    expect(opts.messages[1].content).toContain(ANNOUNCEMENT_BODY.announcement.message);
    expect(opts.messages[1].content).toContain("task-1");

    // The route passes the request's task ids to the validator: an update for
    // an unknown task is dropped, while a known one is kept.
    expect(
      opts.validate({
        changes: [
          {
            type: "update",
            taskId: "unknown-task",
            newDate: { type: "absolute", date: "2027-02-19" },
            reason: "Moved",
            quote: "Moved.",
          },
          {
            type: "update",
            taskId: "task-1",
            newDate: { type: "absolute", date: "2027-02-18" },
            reason: " Extended ",
            quote: " Quote. ",
          },
        ],
      }),
    ).toEqual({
      changes: [
        {
          type: "update",
          taskId: "task-1",
          newDate: { type: "absolute", date: "2027-02-18" },
          reason: "Extended",
          quote: "Quote.",
        },
      ],
    });
  });

  it("returns 503 ai_unavailable when the model call fails", async () => {
    chatJsonMock.mockRejectedValue(new AiUnavailableError("gateway down", 502));

    const response = await announcementPOST(postRequest(ANNOUNCEMENT_BODY));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toMatchObject({ error: "ai_unavailable" });
  });
});
