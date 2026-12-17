import { describe, expect, it } from "vitest";
import type { AnnouncementAiRequest, AnnouncementAiResponse } from "@/lib/ai/contract";
import { combineDateTime } from "@/lib/dates";
import type {
  AnnouncementSuggestion,
  CanvasAnnouncementDTO,
  Module,
  Semester,
  Task,
} from "@/lib/types";
import { runAnnouncementWatcher } from "@/hooks/useAnnouncementWatcher";

function makeSem(overrides: Partial<Semester> = {}): Semester {
  return {
    id: "sem-1",
    name: "AY26/27 Sem 2",
    school: "NUS",
    startDate: "2027-01-11",
    teachingWeeks: 13,
    recessAfterWeek: 6,
    hasReadingWeek: true,
    examWeeks: 2,
    createdAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

const SEM = makeSem();

// Friday 15 Jan 2027, 14:00 local (SGT).
const NOW = new Date(2027, 0, 15, 14, 0);
const at = (date: string, time = "23:59") => combineDateTime(date, time);

function makeModule(overrides: Partial<Module> = {}): Module {
  return {
    id: "mod-cs2040s",
    semesterId: "sem-1",
    code: "CS2040S",
    name: "Data Structures and Algorithms",
    color: "blue",
    archived: false,
    createdAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: "mod-cs2040s",
    title: "Problem Set 3",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 3,
    due: at("2027-01-29"),
    allDay: true,
    subtasks: [],
    source: "manual",
    createdAt: "2026-12-01T00:00:00+08:00",
    updatedAt: "2026-12-01T00:00:00+08:00",
    ...overrides,
  };
}

function makeAnnouncement(
  overrides: Partial<CanvasAnnouncementDTO> = {},
): CanvasAnnouncementDTO {
  return {
    id: 1,
    courseId: 100,
    title: "Deadline extended",
    message: "The deadline for Problem Set 3 has been extended.",
    postedAt: "2027-01-15T10:00:00+08:00",
    htmlUrl: "https://canvas.nus.edu.sg/courses/100/announcements/1",
    ...overrides,
  };
}

function makeExistingSuggestion(
  id: string,
  overrides: Partial<AnnouncementSuggestion> = {},
): AnnouncementSuggestion {
  return {
    id,
    announcementId: 99,
    announcementTitle: "Old announcement",
    htmlUrl: "https://canvas.nus.edu.sg/courses/100/announcements/99",
    moduleId: "mod-cs2040s",
    quote: "Quote.",
    createdAt: "2027-01-15T06:00:00.000Z",
    type: "create",
    title: "Existing suggestion",
    kind: "todo",
    due: at("2027-02-01"),
    allDay: true,
    ...overrides,
  } as AnnouncementSuggestion;
}

function createResponse(title: string): AnnouncementAiResponse {
  return {
    changes: [
      {
        type: "create",
        title,
        kind: "todo",
        date: { type: "absolute", date: "2027-02-01" },
        quote: "Due 1 Feb.",
      },
    ],
  };
}

describe("runAnnouncementWatcher", () => {
  it("force mode analyses every given announcement, including seen and plain ones", async () => {
    const announcements = [
      makeAnnouncement({ id: 1, courseId: 100 }),
      makeAnnouncement({
        id: 2,
        courseId: 101,
        title: "Welcome",
        message: "Slides are on Canvas.",
      }),
    ];
    const requests: AnnouncementAiRequest[] = [];
    const result = await runAnnouncementWatcher(
      announcements,
      {
        seen: [1],
        inbox: undefined,
        courseMap: { "100": "mod-cs2040s", "101": "mod-other" },
        modules: [
          makeModule(),
          makeModule({ id: "mod-other", code: "CS1010S" }),
        ],
        tasks: [makeTask()],
        semester: SEM,
        now: NOW,
        force: true,
      },
      {
        post: async (req) => {
          requests.push(req);
          return createResponse(`New ${req.moduleCode}`);
        },
      },
    );

    expect(requests).toHaveLength(2);
    expect(requests.map((req) => req.moduleCode).sort()).toEqual(["CS1010S", "CS2040S"]);
    expect(requests[0].now).toBe("2027-01-15T14:00:00+08:00");
    expect(requests[0].semester).toEqual({
      name: "AY26/27 Sem 2",
      school: "NUS",
      startDate: "2027-01-11",
      teachingWeeks: 13,
      recessAfterWeek: 6,
      hasReadingWeek: true,
      examWeeks: 2,
    });
    expect(result.seen).toEqual([1, 2]);
    expect(result.inbox.map((s) => s.id).sort()).toEqual(["1:0", "2:0"]);
    expect(result.added).toBe(2);
  });

  it("leaves an announcement unseen when its post fails and analyses the rest", async () => {
    const announcements = [
      makeAnnouncement({ id: 1, title: "Deadline extended" }),
      makeAnnouncement({ id: 2, title: "Deadline postponed" }),
    ];
    const result = await runAnnouncementWatcher(
      announcements,
      {
        seen: [],
        inbox: undefined,
        courseMap: { "100": "mod-cs2040s" },
        modules: [makeModule()],
        tasks: [makeTask()],
        semester: SEM,
        now: NOW,
      },
      {
        post: async (req) => {
          if (req.announcement.title === "Deadline extended") {
            throw new Error("gateway unavailable");
          }
          return createResponse("Recovered task");
        },
      },
    );

    expect(result.seen).toEqual([2]);
    expect(result.inbox.map((s) => s.id)).toEqual(["2:0"]);
    expect(result.added).toBe(1);
  });

  it("skips announcements of ignored courses and marks them seen", async () => {
    const announcements = [
      makeAnnouncement({ id: 1, courseId: 200, title: "Deadline in ignored course" }),
      makeAnnouncement({ id: 2, courseId: 100, title: "Deadline in mapped course" }),
    ];
    const requests: AnnouncementAiRequest[] = [];
    const result = await runAnnouncementWatcher(
      announcements,
      {
        seen: [],
        inbox: undefined,
        courseMap: { "100": "mod-cs2040s", "200": "__ignore__" },
        modules: [makeModule()],
        tasks: [makeTask()],
        semester: SEM,
        now: NOW,
      },
      {
        post: async (req) => {
          requests.push(req);
          return createResponse("Mapped task");
        },
      },
    );

    expect(requests).toHaveLength(1);
    expect(requests[0].announcement.title).toBe("Deadline in mapped course");
    expect(requests[0].moduleCode).toBe("CS2040S");
    expect(result.seen).toEqual([1, 2]);
    expect(result.inbox.map((s) => s.id)).toEqual(["2:0"]);
    expect(result.added).toBe(1);
  });

  it("merges suggestions into the existing inbox", async () => {
    const existing = makeExistingSuggestion("99:0");
    const result = await runAnnouncementWatcher(
      [makeAnnouncement({ id: 42, title: "Problem Set 3 deadline update" })],
      {
        seen: [],
        inbox: [existing],
        courseMap: { "100": "mod-cs2040s" },
        modules: [makeModule()],
        tasks: [makeTask()],
        semester: SEM,
        now: NOW,
      },
      {
        post: async () => ({
          changes: [
            {
              type: "update",
              taskId: "task-1",
              newDate: { type: "absolute", date: "2027-02-18", time: "23:59" },
              reason: "Deadline extended",
              quote: "The deadline has been extended to 18 Feb.",
            },
          ],
        }),
      },
    );

    expect(result.inbox.map((s) => s.id)).toEqual(["99:0", "42:0"]);
    expect(result.inbox[1]).toMatchObject({
      type: "update",
      taskId: "task-1",
      oldDue: at("2027-01-29"),
      newDue: at("2027-02-18", "23:59"),
      moduleId: "mod-cs2040s",
    });
    expect(result.added).toBe(1);
  });
});
