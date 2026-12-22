import { describe, expect, it } from "vitest";
import type { Module } from "@/lib/types";
import { parseQuickAdd } from "@/lib/quickadd";
import { combineDateTime } from "@/lib/dates";

function makeModule(id: string, code: string): Module {
  return {
    id,
    semesterId: "sem-1",
    code,
    name: `${code} module`,
    color: "blue",
    archived: false,
    createdAt: "2026-12-01T00:00:00+08:00",
  };
}

const modules: Module[] = [
  makeModule("mod-cs2040s", "CS2040S"),
  makeModule("mod-ma1521", "MA1521"),
  makeModule("mod-es2660", "ES2660"),
  makeModule("mod-cs2100", "CS2100"),
  makeModule("mod-cs2030s", "CS2030S"),
];

// Tuesday 12 Jan 2027, 10:00 SGT.
const NOW = new Date("2027-01-12T10:00:00+08:00");

const due = (date: string, time: string) => combineDateTime(date, time);

describe("parseQuickAdd: the canonical example", () => {
  it("parses 'CS2040S PS3 due fri 2359 !2'", () => {
    expect(parseQuickAdd("CS2040S PS3 due fri 2359 !2", modules, NOW)).toEqual({
      title: "PS3",
      moduleId: "mod-cs2040s",
      kind: "assignment",
      due: "2027-01-15T23:59:00+08:00",
      allDay: false,
      priority: 2,
    });
  });
});

describe("parseQuickAdd: module codes", () => {
  it("matches module codes case-insensitively and removes them from the title", () => {
    const result = parseQuickAdd("cs2040s PS3", modules, NOW);
    expect(result.moduleId).toBe("mod-cs2040s");
    expect(result.title).toBe("PS3");
  });

  it("matches a module code in the middle of the line", () => {
    const result = parseQuickAdd("Review CS2040S notes", modules, NOW);
    expect(result.moduleId).toBe("mod-cs2040s");
    expect(result.title).toBe("Review notes");
    expect(result.kind).toBe("todo");
  });

  it("does not match partial module codes", () => {
    const result = parseQuickAdd("CS2040 PS3", modules, NOW);
    expect(result.moduleId).toBeNull();
    expect(result.title).toBe("CS2040 PS3");
  });

  it("prefers the longest module code when codes overlap", () => {
    const mods = [...modules, makeModule("mod-cs2040", "CS2040")];
    expect(parseQuickAdd("CS2040S PS3", mods, NOW).moduleId).toBe("mod-cs2040s");
    expect(parseQuickAdd("CS2040 PS3", mods, NOW).moduleId).toBe("mod-cs2040");
    expect(parseQuickAdd("CS2040 PS3", mods, NOW).title).toBe("PS3");
  });

  it("removes repeated occurrences of the module code", () => {
    const result = parseQuickAdd("CS2040S CS2040S lecture 1", modules, NOW);
    expect(result.moduleId).toBe("mod-cs2040s");
    expect(result.title).toBe("lecture 1");
    expect(result.kind).toBe("lecture");
  });

  it("keeps unknown module-like tokens in the title", () => {
    const result = parseQuickAdd("HIST1000 essay due fri", modules, NOW);
    expect(result.moduleId).toBeNull();
    expect(result.title).toBe("HIST1000 essay");
    expect(result.kind).toBe("todo");
    expect(result.due).toBe("2027-01-15T23:59:00+08:00");
  });
});

describe("parseQuickAdd: kind keywords", () => {
  const cases: Array<[string, string]> = [
    ["assignment 2", "assignment"],
    ["assgn 3", "assignment"],
    ["assign 1", "assignment"],
    ["ps4", "assignment"],
    ["pset 2", "assignment"],
    ["problem set 5", "assignment"],
    ["problem-set 5", "assignment"],
    ["quiz 2", "quiz"],
    ["exam", "exam"],
    ["midterm", "exam"],
    ["finals", "exam"],
    ["lecture 3", "lecture"],
    ["lect 3", "lecture"],
    ["tutorial 2", "tutorial"],
    ["tut 2", "tutorial"],
    ["lab 4", "lab"],
    ["reading 1", "reading"],
    ["Buy milk", "todo"],
  ];

  for (const [input, kind] of cases) {
    it(`'${input}' -> ${kind}`, () => {
      const result = parseQuickAdd(input, modules, NOW);
      expect(result.kind).toBe(kind);
      expect(result.title).toBe(input);
    });
  }

  it("keeps kind words in the title", () => {
    expect(parseQuickAdd("MA1521 quiz 3 tomorrow 9am", modules, NOW).title).toBe("quiz 3");
    expect(parseQuickAdd("ES2660 tutorial 2 in 3 days", modules, NOW).title).toBe("tutorial 2");
  });
});

describe("parseQuickAdd: priority", () => {
  it("parses !1..!4", () => {
    for (const p of [1, 2, 3, 4] as const) {
      const result = parseQuickAdd(`CS2040S PS3 !${p}`, modules, NOW);
      expect(result.priority).toBe(p);
      expect(result.title).toBe("PS3");
    }
  });

  it("parses p1..p4 case-insensitively", () => {
    for (const p of [1, 2, 3, 4] as const) {
      expect(parseQuickAdd(`quiz p${p}`, modules, NOW).priority).toBe(p);
      expect(parseQuickAdd(`quiz P${p}`, modules, NOW).priority).toBe(p);
    }
  });

  it("defaults to priority 3", () => {
    expect(parseQuickAdd("Buy milk", modules, NOW).priority).toBe(3);
  });

  it("does not mistake 'PS1' for a priority marker", () => {
    const result = parseQuickAdd("CS2040S PS1", modules, NOW);
    expect(result.priority).toBe(3);
    expect(result.title).toBe("PS1");
    expect(result.kind).toBe("assignment");
  });

  it("does not consume p1 inside words", () => {
    const result = parseQuickAdd("step1 guide", modules, NOW);
    expect(result.priority).toBe(3);
    expect(result.title).toBe("step1 guide");
  });

  it("removes the marker from the title", () => {
    expect(parseQuickAdd("CS2100 lab p2", modules, NOW).title).toBe("lab");
    expect(parseQuickAdd("CS2100 lab !4", modules, NOW).title).toBe("lab");
  });
});

describe("parseQuickAdd: dates", () => {
  it("today -> all-day today at 23:59", () => {
    const result = parseQuickAdd("CS2100 lab report today", modules, NOW);
    expect(result.title).toBe("lab report");
    expect(result.kind).toBe("lab");
    expect(result.due).toBe("2027-01-12T23:59:00+08:00");
    expect(result.allDay).toBe(true);
  });

  it("tonight -> today at 23:59 with explicit time", () => {
    const result = parseQuickAdd("Read chapter 3 tonight", modules, NOW);
    expect(result.title).toBe("Read chapter 3");
    expect(result.kind).toBe("reading");
    expect(result.due).toBe("2027-01-12T23:59:00+08:00");
    expect(result.allDay).toBe(false);
  });

  it("tmr and tomorrow -> tomorrow", () => {
    expect(parseQuickAdd("lab tmr", modules, NOW).due).toBe("2027-01-13T23:59:00+08:00");
    expect(parseQuickAdd("lab tomorrow", modules, NOW).due).toBe("2027-01-13T23:59:00+08:00");
    expect(parseQuickAdd("lab tomorrow", modules, NOW).allDay).toBe(true);
    expect(parseQuickAdd("lab tmr", modules, NOW).title).toBe("lab");
  });

  it("weekday names/abbr resolve to the next occurrence", () => {
    // NOW is Tuesday 12 Jan 2027
    expect(parseQuickAdd("quiz fri", modules, NOW).due).toBe("2027-01-15T23:59:00+08:00");
    expect(parseQuickAdd("quiz friday", modules, NOW).due).toBe("2027-01-15T23:59:00+08:00");
    expect(parseQuickAdd("quiz mon", modules, NOW).due).toBe("2027-01-18T23:59:00+08:00");
    expect(parseQuickAdd("quiz wed", modules, NOW).due).toBe("2027-01-13T23:59:00+08:00");
    expect(parseQuickAdd("quiz sun", modules, NOW).due).toBe("2027-01-17T23:59:00+08:00");
    expect(parseQuickAdd("quiz thurs", modules, NOW).due).toBe("2027-01-14T23:59:00+08:00");
  });

  it("same weekday counts as today", () => {
    expect(parseQuickAdd("quiz tue", modules, NOW).due).toBe("2027-01-12T23:59:00+08:00");
    expect(parseQuickAdd("quiz tuesday", modules, NOW).due).toBe("2027-01-12T23:59:00+08:00");
    expect(parseQuickAdd("quiz tuesday", modules, NOW).title).toBe("quiz");
  });

  it("next <weekday> skips today even for the same weekday", () => {
    expect(parseQuickAdd("quiz next mon", modules, NOW).due).toBe("2027-01-18T23:59:00+08:00");
    expect(parseQuickAdd("quiz next tue", modules, NOW).due).toBe("2027-01-19T23:59:00+08:00");
    expect(parseQuickAdd("quiz next mon", modules, NOW).title).toBe("quiz");
  });

  it("in N days / in N weeks", () => {
    const r = parseQuickAdd("ES2660 tutorial 2 in 3 days", modules, NOW);
    expect(r.due).toBe("2027-01-15T23:59:00+08:00");
    expect(r.title).toBe("tutorial 2");
    expect(parseQuickAdd("lab in 2 weeks", modules, NOW).due).toBe("2027-01-26T23:59:00+08:00");
    expect(parseQuickAdd("lab in 1 day", modules, NOW).title).toBe("lab");
  });

  it("day month formats: '15 jan', 'jan 15', '15/1'", () => {
    expect(parseQuickAdd("quiz 15 jan", modules, NOW).due).toBe("2027-01-15T23:59:00+08:00");
    expect(parseQuickAdd("quiz jan 15", modules, NOW).due).toBe("2027-01-15T23:59:00+08:00");
    expect(parseQuickAdd("quiz 15/1", modules, NOW).due).toBe("2027-01-15T23:59:00+08:00");
    expect(parseQuickAdd("quiz 15 jan", modules, NOW).title).toBe("quiz");
    expect(parseQuickAdd("quiz jan 15", modules, NOW).title).toBe("quiz");
    expect(parseQuickAdd("quiz 15/1", modules, NOW).title).toBe("quiz");
    expect(parseQuickAdd("quiz 1 feb", modules, NOW).due).toBe("2027-02-01T23:59:00+08:00");
    expect(parseQuickAdd("quiz 15/1/2027", modules, NOW).due).toBe("2027-01-15T20:27:00+08:00");
    expect(parseQuickAdd("quiz 15/1/2027", modules, NOW).allDay).toBe(false);
    expect(parseQuickAdd("quiz 15/1/2027", modules, NOW).title).toBe("quiz");
  });

  it("treats a trailing 4-digit input as a 24h time instead of a year", () => {
    const yearIgnored = parseQuickAdd("quiz 15 jan 2030", modules, NOW);
    expect(yearIgnored.due).toBe("2027-01-15T20:30:00+08:00");
    expect(yearIgnored.allDay).toBe(false);
    expect(yearIgnored.title).toBe("quiz");

    const evening = parseQuickAdd("quiz jan 15 2359", modules, NOW);
    expect(evening.due).toBe("2027-01-15T23:59:00+08:00");
    expect(evening.allDay).toBe(false);
    expect(evening.title).toBe("quiz");

    const morning = parseQuickAdd("quiz 15 jan, 0900", modules, NOW);
    expect(morning.due).toBe("2027-01-15T09:00:00+08:00");
    expect(morning.allDay).toBe(false);
    expect(morning.title).toBe("quiz");

    const slash = parseQuickAdd("quiz 15/1/2030", modules, NOW);
    expect(slash.due).toBe("2027-01-15T20:30:00+08:00");
    expect(slash.allDay).toBe(false);
    expect(slash.title).toBe("quiz");

    const rolledYear = parseQuickAdd("quiz 15 dec 2359", modules, new Date("2027-12-20T10:00:00+08:00"));
    expect(rolledYear.due).toBe("2028-12-15T23:59:00+08:00");
  });

  it("rolls a month/day already past this year into next year", () => {
    const dec = new Date("2026-12-20T10:00:00+08:00");
    expect(parseQuickAdd("quiz 15 jan", modules, dec).due).toBe("2027-01-15T23:59:00+08:00");
    expect(parseQuickAdd("quiz 5/1", modules, dec).due).toBe("2027-01-05T23:59:00+08:00");
    expect(parseQuickAdd("quiz 15 dec", modules, dec).due).toBe("2027-12-15T23:59:00+08:00");
    // From 12 Jan 2027, 5/1 has passed -> 5 Jan 2028
    expect(parseQuickAdd("quiz 5/1", modules, NOW).due).toBe("2028-01-05T23:59:00+08:00");
  });

  it("uses today as the date for a date that is today", () => {
    expect(parseQuickAdd("quiz 12 jan", modules, NOW).due).toBe("2027-01-12T23:59:00+08:00");
  });
});

describe("parseQuickAdd: times", () => {
  const cases: Array<[string, string, boolean]> = [
    ["lab tomorrow 23:59", "2027-01-13T23:59:00+08:00", false],
    ["lab tomorrow 2359", "2027-01-13T23:59:00+08:00", false],
    ["lab tomorrow 11pm", "2027-01-13T23:00:00+08:00", false],
    ["lab tomorrow 9am", "2027-01-13T09:00:00+08:00", false],
    ["lab tomorrow 9.30am", "2027-01-13T09:30:00+08:00", false],
    ["lab tomorrow 9:30pm", "2027-01-13T21:30:00+08:00", false],
    ["lab tomorrow 9:05", "2027-01-13T09:05:00+08:00", false],
    ["lab tomorrow 12am", "2027-01-13T00:00:00+08:00", false],
    ["lab tomorrow 12pm", "2027-01-13T12:00:00+08:00", false],
    ["lab 15 jan 13:00", "2027-01-15T13:00:00+08:00", false],
  ];

  for (const [input, expected, allDay] of cases) {
    it(`'${input}' -> ${expected}`, () => {
      const result = parseQuickAdd(input, modules, NOW);
      expect(result.due).toBe(expected);
      expect(result.allDay).toBe(allDay);
      expect(result.title).toBe("lab");
    });
  }

  it("date with no time -> allDay true at 23:59", () => {
    const result = parseQuickAdd("lab friday", modules, NOW);
    expect(result.due).toBe(due("2027-01-15", "23:59"));
    expect(result.allDay).toBe(true);
  });

  it("time without a date defaults to today", () => {
    const result = parseQuickAdd("Submit report at 5pm", modules, NOW);
    expect(result.title).toBe("Submit report");
    expect(result.due).toBe("2027-01-12T17:00:00+08:00");
    expect(result.allDay).toBe(false);
  });

  it("explicit time overrides tonight's implied 23:59", () => {
    const result = parseQuickAdd("lab tonight 8pm", modules, NOW);
    expect(result.due).toBe("2027-01-12T20:00:00+08:00");
    expect(result.allDay).toBe(false);
  });
});

describe("parseQuickAdd: no date or time", () => {
  it("returns due null and allDay false", () => {
    const result = parseQuickAdd("Buy milk", modules, NOW);
    expect(result).toEqual({
      title: "Buy milk",
      moduleId: null,
      kind: "todo",
      due: null,
      allDay: false,
      priority: 3,
    });
  });
});

describe("parseQuickAdd: connectors and whitespace", () => {
  it("removes due/by connector words", () => {
    const r = parseQuickAdd("CS2040S problem set 2 by tomorrow 9am p1", modules, NOW);
    expect(r.title).toBe("problem set 2");
    expect(r.moduleId).toBe("mod-cs2040s");
    expect(r.kind).toBe("assignment");
    expect(r.due).toBe("2027-01-13T09:00:00+08:00");
    expect(r.priority).toBe(1);
  });

  it("removes @ and supports it attached to a date", () => {
    const r = parseQuickAdd("CS2040S lab 3 @ fri 11pm", modules, NOW);
    expect(r.title).toBe("lab 3");
    expect(r.kind).toBe("lab");
    expect(r.due).toBe("2027-01-15T23:00:00+08:00");
  });

  it("tidy whitespace and trailing connector tokens", () => {
    const r = parseQuickAdd("  CS2040S   PS3   due   fri   2359   !2  ", modules, NOW);
    expect(r).toMatchObject({
      title: "PS3",
      moduleId: "mod-cs2040s",
      kind: "assignment",
      due: "2027-01-15T23:59:00+08:00",
      priority: 2,
    });
  });

  it("does not remove words containing due/by as substrings", () => {
    const r = parseQuickAdd("overdue standby notes", modules, NOW);
    expect(r.title).toBe("overdue standby notes");
  });

  it("falls back to a placeholder title when everything was consumed", () => {
    const r = parseQuickAdd("CS2040S tomorrow", modules, NOW);
    expect(r.title).toBe("New task");
    expect(r.moduleId).toBe("mod-cs2040s");
    expect(r.due).toBe("2027-01-13T23:59:00+08:00");
  });
});

describe("parseQuickAdd: connector words and ambiguous dates", () => {
  const titles = (input: string) => parseQuickAdd(input, modules, NOW).title;

  it("removes on/this before the date", () => {
    expect(titles("PS3 due on fri")).toBe("PS3");
    expect(titles("quiz this friday")).toBe("quiz");
  });

  it("reads 'quiz 3 jan 15' as quiz 3 on 15 Jan, keeping times after '15 jan'", () => {
    expect(parseQuickAdd("quiz 3 jan 15", modules, NOW)).toMatchObject({
      title: "quiz 3",
      due: due("2027-01-15", "23:59"),
    });
    for (const [time, expected] of [["5pm", "17:00"], ["2359", "23:59"], ["5:30pm", "17:30"], ["9.30am", "09:30"]]) {
      expect(parseQuickAdd(`quiz 15 jan ${time}`, modules, NOW)).toMatchObject({
        title: "quiz",
        due: due("2027-01-15", expected),
      });
    }
  });

  it("only strips @, by and due next to a date or time, or trailing", () => {
    expect(titles("Email prof@nus.edu.sg")).toBe("Email prof@nus.edu.sg");
    expect(titles("Read Stand by Me")).toBe("Read Stand by Me");
    for (const input of ["PS3 due", "PS3 due fri 2359", "PS3 by 5pm fri", "PS3 due by fri"]) {
      expect(titles(input)).toBe("PS3");
    }
  });

  it("drops a weekday next to an explicit date", () => {
    expect(titles("quiz fri 15 jan")).toBe("quiz");
  });

  it("finds 29 feb in the next year", () => {
    const late = new Date("2027-12-20T10:00:00+08:00");
    expect(parseQuickAdd("quiz 29 feb", modules, late).due).toBe(due("2028-02-29", "23:59"));
  });
});
