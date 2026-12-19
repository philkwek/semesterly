import { describe, expect, it } from "vitest";
import {
  CALENDAR_VIEW_STORAGE_KEY,
  loadCalendarViewPrefs,
  saveCalendarViewPrefs,
} from "./calendarViewPrefs";
import type { CalendarViewPrefs } from "./calendarViewPrefs";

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

const fullPrefs: CalendarViewPrefs = {
  view: "month",
  showClasses: true,
  date: "2027-02-15",
  timetableOrientation: "vertical",
};

describe("calendarViewPrefs", () => {
  it("round trips the view choices", () => {
    const storage = createFakeStorage();

    saveCalendarViewPrefs(fullPrefs, storage);

    expect(storage.data.get(CALENDAR_VIEW_STORAGE_KEY)).toBeDefined();
    expect(loadCalendarViewPrefs(storage)).toEqual(fullPrefs);
  });

  it("returns null for garbage JSON and non-object payloads", () => {
    const storage = createFakeStorage();

    storage.data.set(CALENDAR_VIEW_STORAGE_KEY, "not json {{{");
    expect(loadCalendarViewPrefs(storage)).toBeNull();

    for (const payload of ["null", "[]", '"month"', "42", "true"]) {
      storage.data.set(CALENDAR_VIEW_STORAGE_KEY, payload);
      expect(loadCalendarViewPrefs(storage)).toBeNull();
    }
  });

  it("returns null when storage is empty", () => {
    const storage = createFakeStorage();
    expect(loadCalendarViewPrefs(storage)).toBeNull();
  });

  it("drops invalid fields and keeps valid ones", () => {
    const storage = createFakeStorage();

    storage.data.set(
      CALENDAR_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "day", showClasses: "yes", date: "2027-02-31" }),
    );
    expect(loadCalendarViewPrefs(storage)).toBeNull();

    storage.data.set(
      CALENDAR_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "week", showClasses: true, date: "2027-13-01" }),
    );
    expect(loadCalendarViewPrefs(storage)).toEqual({ view: "week", showClasses: true });

    storage.data.set(
      CALENDAR_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "agenda", showClasses: false, date: "2027-02-15" }),
    );
    expect(loadCalendarViewPrefs(storage)).toEqual({
      view: "agenda",
      showClasses: false,
      date: "2027-02-15",
    });

    storage.data.set(
      CALENDAR_VIEW_STORAGE_KEY,
      JSON.stringify({ view: "timetable", showClasses: false, date: "2027-02-15" }),
    );
    expect(loadCalendarViewPrefs(storage)).toEqual({
      view: "timetable",
      showClasses: false,
      date: "2027-02-15",
    });

    storage.data.set(
      CALENDAR_VIEW_STORAGE_KEY,
      JSON.stringify({
        view: "timetable",
        showClasses: false,
        date: "2027-02-15",
        timetableOrientation: "vertical",
      }),
    );
    expect(loadCalendarViewPrefs(storage)).toEqual({
      view: "timetable",
      showClasses: false,
      date: "2027-02-15",
      timetableOrientation: "vertical",
    });

    storage.data.set(
      CALENDAR_VIEW_STORAGE_KEY,
      JSON.stringify({
        view: "timetable",
        timetableOrientation: "diagonal",
      }),
    );
    expect(loadCalendarViewPrefs(storage)).toEqual({ view: "timetable" });
  });

  it("returns null when reading throws and does not throw when writing throws", () => {
    const brokenRead = createFakeStorage({ failGet: true });
    expect(loadCalendarViewPrefs(brokenRead)).toBeNull();

    const brokenWrite = createFakeStorage({ failSet: true });
    expect(() => saveCalendarViewPrefs(fullPrefs, brokenWrite)).not.toThrow();
  });
});
