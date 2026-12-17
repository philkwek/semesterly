import { describe, expect, it } from "vitest";
import { mergeSettings } from "./backend";

describe("mergeSettings announcement watcher fields", () => {
  it("keeps valid ids and inbox entries, drops malformed ones", () => {
    const merged = mergeSettings({
      canvas: {
        seenAnnouncementIds: [1, "2", 3],
        announcementInbox: [
          { id: "9:0", announcementId: 9, createdAt: "2027-01-01T00:00:00Z", type: "update", taskId: "t1", newDue: "2027-02-01T23:59:00+08:00" },
          { id: "9:1", announcementId: 9, createdAt: "2027-01-01T00:00:00Z", type: "create", title: "Quiz", kind: "nope", due: "2027-02-01T23:59:00+08:00" },
          { type: "update" },
        ],
      },
    });
    expect(merged.canvas.seenAnnouncementIds).toEqual([1, 3]);
    expect(merged.canvas.announcementInbox).toHaveLength(1);
    expect(merged.canvas.announcementInbox?.[0]).toMatchObject({ type: "update", taskId: "t1", allDay: false });
  });
  it("leaves the fields out when never stored", () => {
    const merged = mergeSettings({ canvas: {} });
    expect(merged.canvas.seenAnnouncementIds).toBeUndefined();
    expect(merged.canvas.announcementInbox).toBeUndefined();
  });

  it("strips unsafe htmlUrl schemes from stored inbox entries", () => {
    const merged = mergeSettings({
      canvas: {
        announcementInbox: [
          {
            id: "9:0",
            announcementId: 9,
            htmlUrl: "javascript:alert(1)",
            createdAt: "2027-01-01T00:00:00Z",
            type: "create",
            title: "Quiz",
            kind: "quiz",
            due: "2027-02-01T23:59:00+08:00",
          },
        ],
      },
    });
    expect(merged.canvas.announcementInbox?.[0]?.htmlUrl).toBe("");
  });
});
