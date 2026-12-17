import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasSyncResponse } from "@/lib/types";
import { CanvasClient } from "@/lib/server/canvasClient";
import { POST } from "./route";

const BASE_URL = "https://canvas.example.edu";

const SYNC_RESULT: CanvasSyncResponse = {
  courses: [],
  assignments: [],
  events: [],
  fetchedAt: "2026-09-01T00:00:00.000Z",
};

const BASE_BODY = {
  baseUrl: BASE_URL,
  token: "canvas-token",
};

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/canvas/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

function mockSync(result: CanvasSyncResponse = SYNC_RESULT) {
  return vi.spyOn(CanvasClient.prototype, "sync").mockResolvedValue(result);
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/canvas/sync", () => {
  it("passes default options, with announcements off, to client.sync", async () => {
    const syncSpy = mockSync();

    const response = await POST(postRequest(BASE_BODY));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual(SYNC_RESULT);
    expect(syncSpy).toHaveBeenCalledTimes(1);

    const options = syncSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(options).toEqual({
      includeEvents: false,
      start: undefined,
      end: undefined,
      includeAnnouncements: false,
      announcementsSince: undefined,
    });
  });

  it("forwards includeAnnouncements, announcementsSince and the other options", async () => {
    const announcements = [
      {
        id: 5,
        courseId: 1,
        title: "Deadline moved",
        message: "PS1 now due Friday.",
        postedAt: "2026-09-16T02:00:00Z",
        htmlUrl: "https://canvas.example.edu/announcements/5",
      },
    ];
    const syncSpy = mockSync({ ...SYNC_RESULT, announcements });

    const response = await POST(
      postRequest({
        ...BASE_BODY,
        includeEvents: true,
        start: "2026-09-01",
        end: "2026-12-01",
        includeAnnouncements: true,
        announcementsSince: " 2026-09-15 ",
      }),
    );

    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({ ...SYNC_RESULT, announcements });
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy.mock.calls[0][0]).toEqual({
      includeEvents: true,
      start: "2026-09-01",
      end: "2026-12-01",
      includeAnnouncements: true,
      announcementsSince: "2026-09-15",
    });
  });

  it("returns 400 invalid_input for a non-boolean includeAnnouncements", async () => {
    const invalidValues: unknown[] = ["true", 1, null, []];
    for (const value of invalidValues) {
      const syncSpy = mockSync();
      const response = await POST(
        postRequest({ ...BASE_BODY, includeAnnouncements: value }),
      );
      expect(response.status, String(value)).toBe(400);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
      expect(syncSpy).not.toHaveBeenCalled();
    }
  });

  it("returns 400 invalid_input for an invalid announcementsSince", async () => {
    const invalidValues: unknown[] = ["not-a-date", 20260915, {}];
    for (const value of invalidValues) {
      const syncSpy = mockSync();
      const response = await POST(
        postRequest({ ...BASE_BODY, announcementsSince: value }),
      );
      expect(response.status, String(value)).toBe(400);
      expect(await bodyOf(response)).toMatchObject({ error: "invalid_input" });
      expect(syncSpy).not.toHaveBeenCalled();
    }
  });
});
