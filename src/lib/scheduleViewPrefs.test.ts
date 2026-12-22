import { describe, expect, it } from "vitest";
import {
  SCHEDULE_VIEW_STORAGE_KEY,
  loadScheduleViewPrefs,
  saveScheduleViewPrefs,
} from "./scheduleViewPrefs";
import type { ScheduleViewPrefs } from "./scheduleViewPrefs";

interface FakeStorage {
  data: Map<string, string>;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function createFakeStorage(options: { failGet?: boolean; failSet?: boolean } = {}): FakeStorage {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) {
      if (options.failGet) throw new Error("storage blocked");
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (options.failSet) throw new Error("quota exceeded");
      data.set(key, value);
    },
  };
}

const fullPrefs: ScheduleViewPrefs = {
  view: "month",
  showClasses: true,
  timetableOrientation: "vertical",
};

describe("scheduleViewPrefs", () => {
  it("round trips the view choices", () => {
    const storage = createFakeStorage();

    saveScheduleViewPrefs(fullPrefs, storage);

    expect(storage.data.get(SCHEDULE_VIEW_STORAGE_KEY)).toBeDefined();
    expect(loadScheduleViewPrefs(storage)).toEqual(fullPrefs);
  });

  it("ignores the date that older versions stored", () => {
    const storage = createFakeStorage();
    storage.data.set(
      SCHEDULE_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "week", date: "2027-02-15" }),
    );

    expect(loadScheduleViewPrefs(storage)).toEqual({ view: "week" });
  });

  it("falls back to the legacy calendar-view storage key", () => {
    const storage = createFakeStorage();
    storage.data.set(
      "semesterly:calendar-view",
      JSON.stringify({
        view: "timetable",
        showClasses: false,
        date: "2027-02-15",
        timetableOrientation: "vertical",
      }),
    );

    expect(loadScheduleViewPrefs(storage)).toEqual({
      view: "timetable",
      showClasses: false,
      timetableOrientation: "vertical",
    });
  });

  it("returns null for garbage JSON and non-object payloads", () => {
    const storage = createFakeStorage();

    storage.data.set(SCHEDULE_VIEW_STORAGE_KEY, "not json {{{");
    expect(loadScheduleViewPrefs(storage)).toBeNull();

    for (const payload of ["null", "[]", '"month"', "42", "true"]) {
      storage.data.set(SCHEDULE_VIEW_STORAGE_KEY, payload);
      expect(loadScheduleViewPrefs(storage)).toBeNull();
    }
  });

  it("returns null when storage is empty", () => {
    const storage = createFakeStorage();
    expect(loadScheduleViewPrefs(storage)).toBeNull();
  });

  it("drops invalid fields and keeps valid ones", () => {
    const storage = createFakeStorage();

    storage.data.set(
      SCHEDULE_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "day", showClasses: "yes", date: "2027-02-31" }),
    );
    expect(loadScheduleViewPrefs(storage)).toBeNull();

    storage.data.set(
      SCHEDULE_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "week", showClasses: true, date: "2027-13-01" }),
    );
    expect(loadScheduleViewPrefs(storage)).toEqual({ view: "week", showClasses: true });

    storage.data.set(
      SCHEDULE_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "agenda", showClasses: false, date: "2027-02-15" }),
    );
    expect(loadScheduleViewPrefs(storage)).toEqual({
      view: "agenda",
      showClasses: false,
    });

    storage.data.set(
      SCHEDULE_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "timetable", showClasses: false, date: "2027-02-15" }),
    );
    expect(loadScheduleViewPrefs(storage)).toEqual({
      view: "timetable",
      showClasses: false,
    });

    storage.data.set(
      SCHEDULE_VIEW_STORAGE_KEY,
      JSON.stringify({
        view: "timetable",
        showClasses: false,
        date: "2027-02-15",
        timetableOrientation: "vertical",
      }),
    );
    expect(loadScheduleViewPrefs(storage)).toEqual({
      view: "timetable",
      showClasses: false,
      timetableOrientation: "vertical",
    });

    storage.data.set(
      SCHEDULE_VIEW_STORAGE_KEY,
      JSON.stringify({
        view: "timetable",
        timetableOrientation: "diagonal",
      }),
    );
    expect(loadScheduleViewPrefs(storage)).toEqual({ view: "timetable" });
  });

  it("returns null when reading throws and does not throw when writing throws", () => {
    const brokenRead = createFakeStorage({ failGet: true });
    expect(loadScheduleViewPrefs(brokenRead)).toBeNull();

    const brokenWrite = createFakeStorage({ failSet: true });
    expect(() => saveScheduleViewPrefs(fullPrefs, brokenWrite)).not.toThrow();
  });
});
