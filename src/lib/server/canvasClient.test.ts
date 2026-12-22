import { describe, expect, it } from "vitest";
import type {
  CanvasAnnouncementDTO,
  CanvasAssignmentDTO,
  CanvasCourseDTO,
  CanvasEventDTO,
} from "@/lib/types";
import {
  CanvasClient,
  CanvasError,
  extractCode,
  normaliseBaseUrl,
} from "./canvasClient";

const BASE = "https://canvas.example.edu";

interface RecordedCall {
  url: string;
  init: RequestInit | undefined;
}

function makeFetch(
  handler: (url: URL, init: RequestInit | undefined) => Response | Promise<Response>,
): { fetchImpl: typeof fetch; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const rawUrl =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url: rawUrl, init });
    return handler(new URL(rawUrl), init);
  };
  return { fetchImpl, calls };
}

function isoDateOffset(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function jsonResponse(
  body: unknown,
  options: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: options.status ?? 200,
    headers: { "content-type": "application/json", ...(options.headers ?? {}) },
  });
}

async function captureError(promise: Promise<unknown>): Promise<CanvasError> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CanvasError);
  return caught as CanvasError;
}

describe("normaliseBaseUrl", () => {
  it("strips trailing slashes, paths, queries and hashes", () => {
    expect(normaliseBaseUrl("https://canvas.nus.edu.sg")).toBe("https://canvas.nus.edu.sg");
    expect(normaliseBaseUrl("https://canvas.nus.edu.sg/")).toBe("https://canvas.nus.edu.sg");
    expect(normaliseBaseUrl("https://canvas.nus.edu.sg/courses/1?x=1#top")).toBe(
      "https://canvas.nus.edu.sg",
    );
    expect(normaliseBaseUrl("  https://Canvas.NUS.edu.sg/courses/  ")).toBe(
      "https://canvas.nus.edu.sg",
    );
  });

  it("rejects non-https and invalid hosts with invalid_url", () => {
    const badUrls = [
      "http://canvas.nus.edu.sg",
      "ftp://canvas.nus.edu.sg",
      "not a url",
      "",
      "   ",
      "https://",
      "https://localhost",
      "https://127.0.0.1",
      "https://user:pass@canvas.nus.edu.sg",
      "javascript:alert(1)",
    ];
    for (const bad of badUrls) {
      let caught: unknown;
      try {
        normaliseBaseUrl(bad);
      } catch (error) {
        caught = error;
      }
      expect(caught, bad).toBeInstanceOf(CanvasError);
      expect((caught as CanvasError).code, bad).toBe("invalid_url");
    }
  });
});

describe("extractCode", () => {
  it("extracts common module codes and uppercases them", () => {
    expect(extractCode("CS2040S")).toBe("CS2040S");
    expect(extractCode("GEN2050Y")).toBe("GEN2050Y");
    expect(extractCode("IT2900")).toBe("IT2900");
    expect(extractCode("ACC1701X")).toBe("ACC1701X");
    expect(extractCode("SC1003")).toBe("SC1003");
    expect(extractCode("COR-IS1702")).toBe("COR-IS1702");
    expect(extractCode("cs2040s")).toBe("CS2040S");
  });

  it("extracts codes embedded in course names", () => {
    expect(extractCode("Data Structures and Algorithms (CS2040S)")).toBe("CS2040S");
    expect(extractCode("ACC1701X Accounting for Decision Makers")).toBe("ACC1701X");
    expect(extractCode("Cornerstone: COR-IS1702 Computational Thinking")).toBe("COR-IS1702");
  });

  it("returns null when there is no code", () => {
    expect(extractCode(null)).toBeNull();
    expect(extractCode(undefined)).toBeNull();
    expect(extractCode("")).toBeNull();
    expect(extractCode("Introduction to Computing")).toBeNull();
    expect(extractCode("AY2024 Orientation")).toBeNull();
  });
});

describe("CanvasClient.getSelf", () => {
  it("fetches /users/self with bearer auth", async () => {
    const { fetchImpl, calls } = makeFetch(() =>
      jsonResponse({ id: 42, name: "Ada Lovelace" }),
    );
    const client = new CanvasClient(`${BASE}/`, "secret-token", fetchImpl);
    const user = await client.getSelf();
    expect(user).toEqual({ id: 42, name: "Ada Lovelace" });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${BASE}/api/v1/users/self`);
    const headers = new Headers(calls[0].init?.headers);
    expect(headers.get("authorization")).toBe("Bearer secret-token");
    expect(calls[0].init?.redirect).toBe("error");
  });
});

describe("CanvasClient.getCourses pagination", () => {
  it("follows Link rel=next, sends per_page=100 and maps courses", async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      const page = url.searchParams.get("page");
      if (page === null) {
        return jsonResponse(
          [
            {
              id: 1,
              name: "Data Structures and Algorithms",
              course_code: "CS2040S",
              access_restricted_by_date: false,
            },
            {
              id: 9,
              name: "Restricted Course",
              course_code: "XX0000",
              access_restricted_by_date: true,
            },
          ],
          {
            headers: {
              link: `<${BASE}/api/v1/courses?page=2&per_page=100>; rel="next", <${BASE}/api/v1/courses?page=2>; rel="last"`,
            },
          },
        );
      }
      if (page === "2") {
        return jsonResponse([
          { id: 2, name: "Cornerstone Module", course_code: "COR-IS1702" },
          { id: 3, name: "Programming Methodology (CS1010S)", course_code: "LEARNING" },
        ]);
      }
      throw new Error(`Unexpected page: ${url.toString()}`);
    });

    const client = new CanvasClient(`${BASE}/`, "secret-token", fetchImpl);
    const courses = await client.getCourses();

    expect(calls).toHaveLength(2);
    const first = new URL(calls[0].url);
    expect(first.searchParams.get("per_page")).toBe("100");
    expect(first.searchParams.get("enrollment_state")).toBe("active");
    expect(first.searchParams.getAll("include[]")).toEqual(["term"]);
    expect(first.searchParams.getAll("state[]")).toEqual(["available"]);
    expect(new Headers(calls[0].init?.headers).get("authorization")).toBe(
      "Bearer secret-token",
    );
    expect(new Headers(calls[1].init?.headers).get("authorization")).toBe(
      "Bearer secret-token",
    );

    const expected: CanvasCourseDTO[] = [
      {
        id: 1,
        name: "Data Structures and Algorithms",
        courseCode: "CS2040S",
        moduleCode: "CS2040S",
      },
      { id: 2, name: "Cornerstone Module", courseCode: "COR-IS1702", moduleCode: "COR-IS1702" },
      {
        id: 3,
        name: "Programming Methodology (CS1010S)",
        courseCode: "LEARNING",
        moduleCode: "CS1010S",
      },
    ];
    expect(courses).toEqual(expected);
  });

  it("does not follow a next link on a different origin", async () => {
    let callCount = 0;
    const { fetchImpl } = makeFetch(() => {
      callCount += 1;
      return jsonResponse(
        [{ id: 1, name: "Course", course_code: "CS2040S" }],
        { headers: { link: `<https://evil.example.com/api/v1/courses?page=2>; rel="next"` } },
      );
    });
    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const courses = await client.getCourses();
    expect(callCount).toBe(1);
    expect(courses).toHaveLength(1);
  });

  it("stops after 20 pages", async () => {
    let callCount = 0;
    const { fetchImpl } = makeFetch(() => {
      callCount += 1;
      const nextPage = callCount + 1;
      return jsonResponse([{ id: callCount, name: "C", course_code: "CS2040S" }], {
        headers: {
          link: `<${BASE}/api/v1/courses?page=${nextPage}&per_page=100>; rel="next"`,
        },
      });
    });
    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const courses = await client.getCourses();
    expect(callCount).toBe(20);
    expect(courses).toHaveLength(20);
  });
});

describe("CanvasClient error mapping", () => {
  it("maps 401 to unauthorized", async () => {
    const { fetchImpl } = makeFetch(() =>
      jsonResponse({ errors: [{ message: "Invalid access token." }] }, { status: 401 }),
    );
    const client = new CanvasClient(BASE, "bad-token", fetchImpl);
    const error = await captureError(client.getSelf());
    expect(error.code).toBe("unauthorized");
    expect(error.status).toBe(401);
    expect(error.message).not.toContain("bad-token");
  });

  it("maps 403, 404 and other HTTP failures", async () => {
    const cases = [
      [403, "forbidden"],
      [404, "not_found"],
      [500, "http_error"],
      [503, "http_error"],
    ] as const;
    for (const [status, code] of cases) {
      const { fetchImpl } = makeFetch(() => new Response("{}", { status }));
      const client = new CanvasClient(BASE, "tok", fetchImpl);
      const error = await captureError(client.getSelf());
      expect(error.code).toBe(code);
      expect(error.status).toBe(status);
    }
  });

  it("maps network failures to network", async () => {
    const { fetchImpl } = makeFetch(() => {
      throw new TypeError("fetch failed");
    });
    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const error = await captureError(client.getSelf());
    expect(error.code).toBe("network");
  });
});

describe("CanvasClient.getAssignments", () => {
  it("keeps a long description whole", async () => {
    const long = "word ".repeat(4000).trim();
    const { fetchImpl } = makeFetch(() =>
      jsonResponse([{ id: 1, name: "Project", description: `<p>${long}</p>`, published: true }]),
    );
    const [project] = await new CanvasClient(BASE, "tok", fetchImpl).getAssignments(321);
    expect(project.description).toBe(long);
  });

  it("maps submitted state, quiz/discussion kinds and strips HTML", async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      expect(url.pathname).toBe("/api/v1/courses/321/assignments");
      expect(url.searchParams.getAll("include[]")).toEqual(["submission"]);
      expect(url.searchParams.get("order_by")).toBe("due_at");
      return jsonResponse([
        {
          id: 1,
          name: "Problem Set 1",
          description:
            "<p>Read <b>chapter 1</b> &amp; submit.</p><script>bad()</script>",
          due_at: "2026-09-01T15:59:00Z",
          points_possible: 10,
          html_url: "https://canvas.example.edu/assignments/1",
          published: true,
          submission_types: ["online_upload"],
          submission: {
            workflow_state: "graded",
            submitted_at: "2026-08-30T10:00:00Z",
          },
        },
        {
          id: 2,
          name: "Quiz 1",
          description: null,
          due_at: null,
          points_possible: null,
          html_url: "https://canvas.example.edu/assignments/2",
          published: true,
          submission_types: ["online_quiz"],
          submission: null,
        },
        {
          id: 3,
          name: "Discussion",
          description: "",
          due_at: null,
          points_possible: 5,
          html_url: "",
          published: true,
          submission_types: ["discussion_topic"],
          submission: {
            workflow_state: "unsubmitted",
            submitted_at: "2026-09-02T10:00:00Z",
          },
        },
        {
          id: 4,
          name: "Draft",
          description: "",
          published: false,
          submission_types: ["online_upload"],
        },
        {
          id: 5,
          name: "Pending Review",
          description: "",
          published: true,
          submission_types: ["online_upload"],
          submission: { workflow_state: "pending_review", submitted_at: null },
        },
      ]);
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const assignments = await client.getAssignments(321);

    expect(calls).toHaveLength(1);
    expect(assignments.map((a) => a.id)).toEqual([1, 2, 3, 5]);

    const first = assignments[0];
    expect(first).toEqual<CanvasAssignmentDTO>({
      id: 1,
      courseId: 321,
      name: "Problem Set 1",
      description: "Read chapter 1 & submit.",
      dueAt: "2026-09-01T15:59:00Z",
      pointsPossible: 10,
      htmlUrl: "https://canvas.example.edu/assignments/1",
      submitted: true,
      kind: "assignment",
    });

    const quiz = assignments[1];
    expect(quiz.submitted).toBe(false);
    expect(quiz.kind).toBe("quiz");
    expect(quiz.description).toBe("");
    expect(quiz.pointsPossible).toBeNull();
    expect(quiz.dueAt).toBeNull();

    const discussion = assignments[2];
    expect(discussion.submitted).toBe(true);
    expect(discussion.kind).toBe("discussion");

    const pending = assignments[3];
    expect(pending.submitted).toBe(true);
    expect(pending.kind).toBe("assignment");
  });
});

describe("CanvasClient.getEvents", () => {
  it("chunks context codes in groups of 10 and parses course ids", async () => {
    const courseIds = Array.from({ length: 12 }, (_, index) => index + 1);
    const { fetchImpl, calls } = makeFetch((url) => {
      expect(url.pathname).toBe("/api/v1/calendar_events");
      expect(url.searchParams.get("type")).toBe("event");
      expect(url.searchParams.get("start_date")).toBe("2026-09-01");
      expect(url.searchParams.get("end_date")).toBe("2026-12-01");
      const contextCodes = url.searchParams.getAll("context_codes[]");
      return jsonResponse(
        contextCodes.map((contextCode, index) => ({
          id: `${contextCode}-${index}`,
          context_code: contextCode,
          title: `Event ${contextCode}`,
          start_at: "2026-09-10T02:00:00Z",
          end_at: null,
          all_day: index === 0,
          html_url: "https://canvas.example.edu/events/1",
        })),
      );
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const events = await client.getEvents(courseIds, "2026-09-01", "2026-12-01");

    expect(calls).toHaveLength(2);
    const firstCodes = new URL(calls[0].url).searchParams.getAll("context_codes[]");
    const secondCodes = new URL(calls[1].url).searchParams.getAll("context_codes[]");
    expect(firstCodes).toHaveLength(10);
    expect(firstCodes[0]).toBe("course_1");
    expect(secondCodes).toEqual(["course_11", "course_12"]);

    expect(events).toHaveLength(12);
    expect(events[0]).toEqual<CanvasEventDTO>({
      id: "course_1-0",
      courseId: 1,
      title: "Event course_1",
      startAt: "2026-09-10T02:00:00Z",
      endAt: null,
      allDay: true,
      htmlUrl: "https://canvas.example.edu/events/1",
    });
    expect(events[11].courseId).toBe(12);
    expect(events[11].allDay).toBe(false);
  });

  it("returns no events and makes no requests for an empty course list", async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResponse([]));
    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const events = await client.getEvents([], "2026-09-01", "2026-12-01");
    expect(events).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});

describe("CanvasClient.getAnnouncements", () => {
  it("maps announcements, strips HTML, falls back for postedAt and skips invalid items", async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      expect(url.pathname).toBe("/api/v1/announcements");
      expect(url.searchParams.getAll("context_codes[]")).toEqual(["course_7"]);
      expect(url.searchParams.get("start_date")).toBe("2026-09-01");
      expect(url.searchParams.get("end_date")).toBe(isoDateOffset(1));
      expect(url.searchParams.get("active_only")).toBe("true");
      return jsonResponse([
        {
          id: 12,
          context_code: "course_7",
          title: "Week 5",
          message: "<p>Read <b>chapter 4</b> &amp; prepare.</p><script>bad()</script>",
          posted_at: null,
          delayed_post_at: null,
          created_at: "2026-09-03T02:00:00Z",
          html_url: "https://canvas.example.edu/announcements/12",
        },
        {
          id: 10,
          context_code: "course_7",
          title: "Week 4 update",
          message: "<div>Room changed to <i>LT1</i></div>",
          posted_at: "2026-09-02T02:00:00Z",
          delayed_post_at: "2026-09-05T02:00:00Z",
          created_at: "2026-09-01T02:00:00Z",
          html_url: null,
        },
        {
          id: 11,
          context_code: "course_7",
          title: "Delayed",
          message: "",
          posted_at: null,
          delayed_post_at: "2026-09-01T02:00:00Z",
          created_at: "2026-08-30T02:00:00Z",
          html_url: "",
        },
        {
          id: "not-a-number",
          context_code: "course_7",
          title: "Bad id",
          message: "ignore",
          posted_at: "2026-09-01T02:00:00Z",
        },
        {
          id: 13,
          context_code: "account_7",
          title: "Bad context",
          message: "ignore",
          posted_at: "2026-09-01T02:00:00Z",
        },
        {
          id: 14,
          context_code: "course_7",
          title: "No date",
          message: "ignore",
          posted_at: null,
          delayed_post_at: null,
          created_at: null,
        },
      ]);
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const announcements = await client.getAnnouncements([7], "2026-09-01");

    expect(calls).toHaveLength(1);
    expect(announcements.map((a) => a.id)).toEqual([11, 10, 12]);
    expect(announcements[1]).toEqual<CanvasAnnouncementDTO>({
      id: 10,
      courseId: 7,
      title: "Week 4 update",
      message: "Room changed to LT1",
      postedAt: "2026-09-02T02:00:00Z",
      htmlUrl: "",
    });
    expect(announcements[0].message).toBe("");
    expect(announcements[0].postedAt).toBe("2026-09-01T02:00:00Z");
    expect(announcements[2].message).toBe("Read chapter 4 & prepare.");
    expect(announcements[2].postedAt).toBe("2026-09-03T02:00:00Z");
  });

  it("truncates the stripped message to 6000 characters", async () => {
    const longMessage = `<p>${"a".repeat(7000)}</p>`;
    const { fetchImpl } = makeFetch(() =>
      jsonResponse([
        {
          id: 1,
          context_code: "course_1",
          title: "Long",
          message: longMessage,
          posted_at: "2026-09-01T02:00:00Z",
        },
      ]),
    );
    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const announcements = await client.getAnnouncements([1], "2026-09-01");
    expect(announcements[0].message.length).toBe(6000);
    expect(announcements[0].message.endsWith("…")).toBe(true);
  });

  it("chunks context codes in groups of 10 across two requests for 12 courses", async () => {
    const courseIds = Array.from({ length: 12 }, (_, index) => index + 1);
    const { fetchImpl, calls } = makeFetch((url) => {
      expect(url.pathname).toBe("/api/v1/announcements");
      expect(url.searchParams.get("start_date")).toBe("2026-09-01");
      expect(url.searchParams.get("end_date")).toBe(isoDateOffset(1));
      expect(url.searchParams.get("active_only")).toBe("true");
      const contextCodes = url.searchParams.getAll("context_codes[]");
      return jsonResponse(
        contextCodes.map((contextCode) => ({
          id: 100 + Number(contextCode.split("_")[1]),
          context_code: contextCode,
          title: `Announcement ${contextCode}`,
          message: "<p>Body</p>",
          posted_at: "2026-09-02T02:00:00Z",
          html_url: "https://canvas.example.edu/announcements/1",
        })),
      );
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const announcements = await client.getAnnouncements(courseIds, "2026-09-01");

    expect(calls).toHaveLength(2);
    const firstCodes = new URL(calls[0].url).searchParams.getAll("context_codes[]");
    const secondCodes = new URL(calls[1].url).searchParams.getAll("context_codes[]");
    expect(firstCodes).toHaveLength(10);
    expect(firstCodes[0]).toBe("course_1");
    expect(secondCodes).toEqual(["course_11", "course_12"]);
    expect(announcements).toHaveLength(12);
  });

  it("sorts by postedAt ascending and de-duplicates by id", async () => {
    const { fetchImpl, calls } = makeFetch(() =>
      jsonResponse([
        {
          id: 2,
          context_code: "course_1",
          title: "Later",
          message: "b",
          posted_at: "2026-09-05T02:00:00Z",
        },
        {
          id: 1,
          context_code: "course_1",
          title: "Earlier",
          message: "a",
          posted_at: "2026-09-01T02:00:00Z",
        },
        {
          id: 3,
          context_code: "course_1",
          title: "Middle",
          message: "m",
          posted_at: "2026-09-03T02:00:00Z",
        },
        {
          id: 1,
          context_code: "course_1",
          title: "Earlier duplicate",
          message: "dup",
          posted_at: "2026-09-01T02:00:00Z",
        },
      ]),
    );

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const announcements = await client.getAnnouncements([1], "2026-09-01");

    expect(calls).toHaveLength(1);
    expect(announcements.map((a) => a.id)).toEqual([1, 3, 2]);
    expect(announcements[0].title).toBe("Earlier");
  });

  it("returns no announcements and makes no requests for an empty course list", async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResponse([]));
    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const announcements = await client.getAnnouncements([], "2026-09-01");
    expect(announcements).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("keeps earlier chunks when a later chunk returns 403 and clamps future since to endDate", async () => {
    let callIndex = 0;
    const { fetchImpl, calls } = makeFetch(() => {
      callIndex += 1;
      if (callIndex === 1) {
        return jsonResponse([
          {
            id: 101,
            context_code: "course_1",
            title: "Kept",
            message: "still here",
            posted_at: "2026-09-01T02:00:00Z",
          },
        ]);
      }
      return jsonResponse({ errors: [{ message: "Forbidden" }] }, { status: 403 });
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const ids = Array.from({ length: 12 }, (_, i) => i + 1);
    const announcements = await client.getAnnouncements(ids, "2099-01-01");

    expect(announcements.map((a) => a.id)).toEqual([101]);
    expect(calls).toHaveLength(2);
    const firstUrl = new URL(calls[0].url);
    const startDate = firstUrl.searchParams.get("start_date");
    const endDate = firstUrl.searchParams.get("end_date");
    expect(startDate).toBe(endDate);
  });
});

describe("CanvasClient.sync", () => {
  it("skips courses whose assignments return 403 and omits events by default", async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      switch (url.pathname) {
        case "/api/v1/courses":
          return jsonResponse([
            { id: 1, name: "CS2040S Data Structures", course_code: "CS2040S" },
            { id: 2, name: "ACC1701X Accounting", course_code: "ACC1701X" },
            { id: 3, name: "IT2900 Cloud", course_code: "IT2900" },
          ]);
        case "/api/v1/courses/1/assignments":
          return jsonResponse([
            { id: 11, name: "A1", published: true, submission_types: ["online_upload"] },
          ]);
        case "/api/v1/courses/2/assignments":
          return jsonResponse({ errors: [{ message: "Forbidden" }] }, { status: 403 });
        case "/api/v1/courses/3/assignments":
          return jsonResponse([
            { id: 31, name: "Quiz", published: true, submission_types: ["online_quiz"] },
          ]);
        default:
          throw new Error(`Unexpected request: ${url.pathname}`);
      }
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const result = await client.sync();

    expect(result.courses.map((c) => c.id)).toEqual([1, 2, 3]);
    expect(result.assignments.map((a) => a.id)).toEqual([11, 31]);
    expect(result.assignments.find((a) => a.id === 31)?.kind).toBe("quiz");
    expect(result.events).toEqual([]);
    expect(
      calls.some((call) => new URL(call.url).pathname === "/api/v1/calendar_events"),
    ).toBe(false);
    expect(
      calls.some((call) => new URL(call.url).pathname === "/api/v1/announcements"),
    ).toBe(false);
    expect("announcements" in result).toBe(false);
    expect(new Date(result.fetchedAt).toISOString()).toBe(result.fetchedAt);
  });

  it("includes announcements when requested and passes announcementsSince", async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      switch (url.pathname) {
        case "/api/v1/courses":
          return jsonResponse([{ id: 1, name: "Course One", course_code: "CS2040S" }]);
        case "/api/v1/courses/1/assignments":
          return jsonResponse([
            { id: 11, name: "A1", published: true, submission_types: ["online_upload"] },
          ]);
        case "/api/v1/announcements":
          expect(url.searchParams.getAll("context_codes[]")).toEqual(["course_1"]);
          expect(url.searchParams.get("start_date")).toBe("2026-09-15");
          expect(url.searchParams.get("end_date")).toBe(isoDateOffset(1));
          expect(url.searchParams.get("active_only")).toBe("true");
          return jsonResponse([
            {
              id: 5,
              context_code: "course_1",
              title: "Deadline moved",
              message: "<p>PS1 now due Friday.</p>",
              posted_at: "2026-09-16T02:00:00Z",
              html_url: "https://canvas.example.edu/announcements/5",
            },
          ]);
        default:
          throw new Error(`Unexpected request: ${url.pathname}`);
      }
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const result = await client.sync({
      includeAnnouncements: true,
      announcementsSince: "2026-09-15",
    });

    expect(result.assignments.map((a) => a.id)).toEqual([11]);
    expect(result.announcements).toEqual<CanvasAnnouncementDTO[]>([
      {
        id: 5,
        courseId: 1,
        title: "Deadline moved",
        message: "PS1 now due Friday.",
        postedAt: "2026-09-16T02:00:00Z",
        htmlUrl: "https://canvas.example.edu/announcements/5",
      },
    ]);
    expect(calls.some((call) => new URL(call.url).pathname === "/api/v1/announcements")).toBe(
      true,
    );
  });

  it("returns empty announcements when Canvas forbids them, keeping assignments", async () => {
    const { fetchImpl } = makeFetch((url) => {
      switch (url.pathname) {
        case "/api/v1/courses":
          return jsonResponse([{ id: 1, name: "Course One", course_code: "CS2040S" }]);
        case "/api/v1/courses/1/assignments":
          return jsonResponse([
            { id: 11, name: "A1", published: true, submission_types: ["online_upload"] },
          ]);
        case "/api/v1/announcements":
          return jsonResponse({ errors: [{ message: "Forbidden" }] }, { status: 403 });
        default:
          throw new Error(`Unexpected request: ${url.pathname}`);
      }
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const result = await client.sync({
      includeAnnouncements: true,
      announcementsSince: "2026-09-01",
    });

    expect(result.announcements).toEqual([]);
    expect(result.assignments.map((a) => a.id)).toEqual([11]);
  });

  it("falls back to start then 30 days ago for the announcement window", async () => {
    const makeHandler = () =>
      makeFetch((url) => {
        switch (url.pathname) {
          case "/api/v1/courses":
            return jsonResponse([{ id: 1, name: "Course One", course_code: "CS2040S" }]);
          case "/api/v1/courses/1/assignments":
            return jsonResponse([]);
          case "/api/v1/announcements":
            return jsonResponse([]);
          default:
            throw new Error(`Unexpected request: ${url.pathname}`);
        }
      });

    const first = makeHandler();
    const firstClient = new CanvasClient(BASE, "tok", first.fetchImpl);
    await firstClient.sync({ includeAnnouncements: true, start: "2026-09-01" });
    const firstAnnouncementCall = first.calls.find(
      (call) => new URL(call.url).pathname === "/api/v1/announcements",
    );
    expect(firstAnnouncementCall).toBeDefined();
    expect(
      new URL(firstAnnouncementCall?.url ?? "").searchParams.get("start_date"),
    ).toBe("2026-09-01");

    const second = makeHandler();
    const secondClient = new CanvasClient(BASE, "tok", second.fetchImpl);
    await secondClient.sync({ includeAnnouncements: true });
    const secondAnnouncementCall = second.calls.find(
      (call) => new URL(call.url).pathname === "/api/v1/announcements",
    );
    expect(secondAnnouncementCall).toBeDefined();
    expect(
      new URL(secondAnnouncementCall?.url ?? "").searchParams.get("start_date"),
    ).toBe(isoDateOffset(-30));
  });

  it("does not swallow a non-403/404 announcement error", async () => {
    const { fetchImpl } = makeFetch((url) => {
      switch (url.pathname) {
        case "/api/v1/courses":
          return jsonResponse([{ id: 1, name: "Course One", course_code: "CS2040S" }]);
        case "/api/v1/courses/1/assignments":
          return jsonResponse([]);
        case "/api/v1/announcements":
          return new Response("{}", { status: 500 });
        default:
          throw new Error(`Unexpected request: ${url.pathname}`);
      }
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const error = await captureError(
      client.sync({ includeAnnouncements: true, announcementsSince: "2026-09-01" }),
    );
    expect(error.code).toBe("http_error");
    expect(error.status).toBe(500);
  });

  it("includes events when requested, skips 404 courses and passes the date range", async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      switch (url.pathname) {
        case "/api/v1/courses":
          return jsonResponse([
            { id: 1, name: "Course One", course_code: "CS2040S" },
            { id: 2, name: "Course Two", course_code: "IT2900" },
          ]);
        case "/api/v1/courses/1/assignments":
          return jsonResponse([
            { id: 11, name: "A1", published: true, submission_types: ["online_upload"] },
          ]);
        case "/api/v1/courses/2/assignments":
          return jsonResponse({ errors: [{ message: "Not found" }] }, { status: 404 });
        case "/api/v1/calendar_events":
          expect(url.searchParams.getAll("context_codes[]")).toEqual(["course_1", "course_2"]);
          expect(url.searchParams.get("start_date")).toBe("2026-09-01");
          expect(url.searchParams.get("end_date")).toBe("2026-12-01");
          return jsonResponse([
            {
              id: 99,
              context_code: "course_1",
              title: "Midterm",
              start_at: "2026-10-01T01:00:00Z",
              end_at: "2026-10-01T03:00:00Z",
              all_day: false,
              html_url: "https://canvas.example.edu/events/99",
            },
          ]);
        default:
          throw new Error(`Unexpected request: ${url.pathname}`);
      }
    });

    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const result = await client.sync({
      includeEvents: true,
      start: "2026-09-01",
      end: "2026-12-01",
    });

    expect(result.assignments.map((a) => a.id)).toEqual([11]);
    expect(result.events).toHaveLength(1);
    expect(result.events[0].courseId).toBe(1);
    expect(result.events[0].title).toBe("Midterm");
    expect(
      calls.some((call) => new URL(call.url).pathname === "/api/v1/calendar_events"),
    ).toBe(true);
  });

  it("does not swallow a non-403/404 assignment error", async () => {
    const { fetchImpl } = makeFetch((url) => {
      switch (url.pathname) {
        case "/api/v1/courses":
          return jsonResponse([{ id: 1, name: "Course", course_code: "CS2040S" }]);
        case "/api/v1/courses/1/assignments":
          return new Response("{}", { status: 500 });
        default:
          throw new Error(`Unexpected request: ${url.pathname}`);
      }
    });
    const client = new CanvasClient(BASE, "tok", fetchImpl);
    const error = await captureError(client.sync());
    expect(error.code).toBe("http_error");
    expect(error.status).toBe(500);
  });
});
