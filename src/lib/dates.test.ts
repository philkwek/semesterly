import { describe, expect, it } from "vitest";
import {
  addDays,
  calendarDayDiff,
  combineDateTime,
  formatDue,
  formatDueNotification,
  isoWeekday,
  parseISODate,
  relativeBucket,
  startOfISOWeek,
  toISODate,
} from "@/lib/dates";

// Asia/Singapore is UTC+8 with no DST; tests run with TZ=Asia/Singapore.
const at = (iso: string) => new Date(iso);

describe("toISODate / parseISODate", () => {
  it("formats local dates as YYYY-MM-DD", () => {
    expect(toISODate(new Date(2027, 0, 11))).toBe("2027-01-11");
    expect(toISODate(new Date(2027, 11, 5, 23, 59))).toBe("2027-12-05");
    expect(toISODate(new Date(2027, 8, 9, 0, 0))).toBe("2027-09-09");
  });

  it("parses dates as local midnight", () => {
    const d = parseISODate("2027-01-15");
    expect(d.getFullYear()).toBe(2027);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(15);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
  });

  it("round-trips", () => {
    expect(toISODate(parseISODate("2027-03-01"))).toBe("2027-03-01");
  });
});

describe("addDays / calendarDayDiff / startOfISOWeek", () => {
  it("adds days across month and year boundaries", () => {
    expect(toISODate(addDays(parseISODate("2027-01-30"), 3))).toBe("2027-02-02");
    expect(toISODate(addDays(parseISODate("2027-12-30"), 5))).toBe("2028-01-04");
    expect(toISODate(addDays(parseISODate("2027-03-01"), -1))).toBe("2027-02-28");
  });

  it("computes calendar day differences regardless of time of day", () => {
    expect(calendarDayDiff(at("2027-01-11T23:59:00+08:00"), at("2027-01-12T00:01:00+08:00"))).toBe(1);
    expect(calendarDayDiff(at("2027-01-12T00:01:00+08:00"), at("2027-01-11T23:59:00+08:00"))).toBe(-1);
    expect(calendarDayDiff(at("2027-01-11T00:00:00+08:00"), at("2027-01-11T23:59:00+08:00"))).toBe(0);
  });

  it("finds Monday of the ISO week", () => {
    // 2027-01-11 is a Monday
    expect(toISODate(startOfISOWeek(at("2027-01-11T10:00:00+08:00")))).toBe("2027-01-11");
    expect(toISODate(startOfISOWeek(at("2027-01-15T23:00:00+08:00")))).toBe("2027-01-11");
    expect(toISODate(startOfISOWeek(at("2027-01-17T23:59:00+08:00")))).toBe("2027-01-11");
    expect(toISODate(startOfISOWeek(at("2027-01-18T00:00:00+08:00")))).toBe("2027-01-18");
  });
});

describe("isoWeekday", () => {
  it("returns 1 for Monday .. 7 for Sunday", () => {
    expect(isoWeekday(at("2027-01-11T12:00:00+08:00"))).toBe(1);
    expect(isoWeekday(at("2027-01-12T12:00:00+08:00"))).toBe(2);
    expect(isoWeekday(at("2027-01-15T12:00:00+08:00"))).toBe(5);
    expect(isoWeekday(at("2027-01-16T12:00:00+08:00"))).toBe(6);
    expect(isoWeekday(at("2027-01-17T12:00:00+08:00"))).toBe(7);
  });
});

describe("combineDateTime", () => {
  it("returns an ISO datetime with the local +08:00 offset", () => {
    expect(combineDateTime("2027-01-15", "23:59")).toBe("2027-01-15T23:59:00+08:00");
    expect(combineDateTime("2027-01-11", "09:00")).toBe("2027-01-11T09:00:00+08:00");
  });

  it("parses to the right instant", () => {
    const d = new Date(combineDateTime("2027-01-15", "23:59"));
    // 23:59 SGT == 15:59 UTC
    expect(d.toISOString()).toBe("2027-01-15T15:59:00.000Z");
  });

  it("pads single-digit times and accepts compact HHmm", () => {
    expect(combineDateTime("2027-01-15", "9:05")).toBe("2027-01-15T09:05:00+08:00");
    expect(combineDateTime("2027-01-15", "0905")).toBe("2027-01-15T09:05:00+08:00");
  });
});

describe("formatDue", () => {
  const now = at("2027-01-12T10:00:00+08:00"); // Tuesday

  it("always includes the date and weekday", () => {
    expect(formatDue(combineDateTime("2027-01-12", "23:59"), now)).toBe(
      "Today 12 Jan, Tue 23:59",
    );
    expect(formatDue(combineDateTime("2027-01-13", "10:00"), now)).toBe(
      "Tomorrow 13 Jan, Wed 10:00",
    );
    expect(formatDue(combineDateTime("2027-01-15", "23:59"), now)).toBe("15 Jan, Fri 23:59");
    // 6 days ahead (Monday)
    expect(formatDue(combineDateTime("2027-01-18", "09:00"), now)).toBe("18 Jan, Mon 09:00");
  });

  it("formats absolute dates beyond 6 days", () => {
    expect(formatDue(combineDateTime("2027-01-19", "23:59"), now)).toBe("19 Jan, Tue 23:59");
    expect(formatDue(combineDateTime("2027-12-05", "08:00"), now)).toBe("5 Dec, Sun 08:00");
  });

  it("formats past dues with Yesterday or Nd overdue", () => {
    expect(formatDue(combineDateTime("2027-01-11", "23:59"), now)).toBe(
      "Yesterday 11 Jan, Mon 23:59",
    );
    expect(formatDue(combineDateTime("2027-01-09", "23:59"), now)).toBe(
      "9 Jan, Sat 23:59 · 3d overdue",
    );
    expect(formatDue(combineDateTime("2027-01-10", "23:59"), now)).toBe(
      "10 Jan, Sun 23:59 · 2d overdue",
    );
  });

  it("uses Today for earlier today", () => {
    expect(formatDue(combineDateTime("2027-01-12", "08:00"), now)).toBe(
      "Today 12 Jan, Tue 08:00",
    );
  });
});

describe("formatDueNotification", () => {
  const now = at("2027-01-12T10:00:00+08:00"); // Tuesday

  it("formats today and tomorrow as a sentence", () => {
    expect(formatDueNotification(combineDateTime("2027-01-12", "23:59"), now)).toBe(
      "Due today at 23:59",
    );
    expect(formatDueNotification(combineDateTime("2027-01-13", "10:00"), now)).toBe(
      "Due tomorrow at 10:00",
    );
  });

  it("formats weekday labels within 6 days", () => {
    expect(formatDueNotification(combineDateTime("2027-01-15", "23:59"), now)).toBe(
      "Due Fri at 23:59",
    );
    expect(formatDueNotification(combineDateTime("2027-01-18", "09:00"), now)).toBe(
      "Due Mon at 09:00",
    );
  });

  it("formats absolute dates beyond 6 days", () => {
    expect(formatDueNotification(combineDateTime("2027-01-19", "23:59"), now)).toBe(
      "Due 19 Jan at 23:59",
    );
    expect(formatDueNotification(combineDateTime("2027-12-05", "08:00"), now)).toBe(
      "Due 5 Dec at 08:00",
    );
  });

  it("formats past dues", () => {
    expect(formatDueNotification(combineDateTime("2027-01-11", "23:59"), now)).toBe(
      "Due yesterday",
    );
    expect(formatDueNotification(combineDateTime("2027-01-09", "23:59"), now)).toBe(
      "Due 3d overdue",
    );
  });
});

describe("relativeBucket", () => {
  const now = at("2027-01-12T10:00:00+08:00"); // Tuesday

  it("returns none for null", () => {
    expect(relativeBucket(null, now)).toBe("none");
  });

  it("returns overdue for past dues", () => {
    expect(relativeBucket(combineDateTime("2027-01-12", "09:59"), now)).toBe("overdue");
    expect(relativeBucket(combineDateTime("2027-01-11", "23:59"), now)).toBe("overdue");
  });

  it("buckets today and tomorrow", () => {
    expect(relativeBucket(combineDateTime("2027-01-12", "10:00"), now)).toBe("today");
    expect(relativeBucket(combineDateTime("2027-01-12", "23:59"), now)).toBe("today");
    expect(relativeBucket(combineDateTime("2027-01-13", "00:00"), now)).toBe("tomorrow");
  });

  it("buckets thisWeek, nextWeek and later", () => {
    expect(relativeBucket(combineDateTime("2027-01-14", "12:00"), now)).toBe("thisWeek");
    expect(relativeBucket(combineDateTime("2027-01-17", "23:59"), now)).toBe("thisWeek");
    expect(relativeBucket(combineDateTime("2027-01-18", "00:00"), now)).toBe("nextWeek");
    expect(relativeBucket(combineDateTime("2027-01-24", "23:59"), now)).toBe("nextWeek");
    expect(relativeBucket(combineDateTime("2027-01-25", "00:00"), now)).toBe("later");
  });

  it("buckets with ISO weeks from Sunday's perspective", () => {
    const sunday = at("2027-01-17T20:00:00+08:00");
    // Monday is still "tomorrow", Wednesday falls into next ISO week.
    expect(relativeBucket(combineDateTime("2027-01-18", "09:00"), sunday)).toBe("tomorrow");
    expect(relativeBucket(combineDateTime("2027-01-20", "09:00"), sunday)).toBe("nextWeek");
    expect(relativeBucket(combineDateTime("2027-01-17", "23:00"), sunday)).toBe("today");
  });
});
