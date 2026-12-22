import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/types";
import {
  cloneSettings,
  mergeSettings,
  normalizeTask,
  settingsForBackup,
  settingsFromBackup,
} from "./backend";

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

describe("excludedRefs and userEdited", () => {
  it("round-trips excludedRefs as a copy, strings only", () => {
    const merged = mergeSettings({ canvas: { excludedRefs: ["a", 2, "b"] } });
    expect(merged.canvas.excludedRefs).toEqual(["a", "b"]);
    const clone = cloneSettings(merged);
    expect(clone.canvas.excludedRefs).toEqual(["a", "b"]);
    expect(clone.canvas.excludedRefs).not.toBe(merged.canvas.excludedRefs);
    expect(mergeSettings({}).canvas.excludedRefs).toBeUndefined();
  });

  it("keeps a valid userEdited and drops bad entries", () => {
    const task = (userEdited: unknown) => ({ id: "t", userEdited }) as unknown as Task;
    const valid = task(["due", "title"]);
    expect(normalizeTask(valid)).toBe(valid);
    expect(normalizeTask(task(["title", "nope"])).userEdited).toEqual(["title"]);
    for (const bad of [[], "title", ["nope"], null]) {
      expect("userEdited" in normalizeTask(task(bad))).toBe(false);
    }
  });
});

describe("backup Canvas token", () => {
  const live = mergeSettings({ canvas: { token: "test-token" } });

  it("is stripped on export without touching live settings", () => {
    expect(settingsForBackup(live).canvas.token).toBeNull();
    expect(live.canvas.token).toBe("test-token");
  });

  it("keeps the current token on import unless the backup has one", () => {
    expect(settingsFromBackup(settingsForBackup(live), live).canvas.token).toBe("test-token");
    const old = mergeSettings({ canvas: { token: "old-token" } });
    expect(settingsFromBackup(old, live).canvas.token).toBe("old-token");
    const elsewhere = mergeSettings({ canvas: { baseUrl: "https://other.example" } });
    expect(settingsFromBackup(elsewhere, live).canvas.token).toBeNull();
  });
});
