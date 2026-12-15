import { describe, expect, it } from "vitest";
import {
  ABBR_TO_LESSON_TYPE,
  mapNusmodsModule,
  parseNusmodsShareUrl,
} from "@/lib/nusmods";

// Realistic API v2 module payload.
// https://api.nusmods.com/v2/2026-2027/modules/CS2040S.json
const CS2040S_JSON = {
  moduleCode: "CS2040S",
  title: "Data Structures and Algorithms",
  moduleCredit: "4",
  semesterData: [
    {
      semester: 1,
      timetable: [
        {
          classNo: "1",
          startTime: "0800",
          endTime: "1000",
          weeks: [1, 2, 3],
          venue: "LT1",
          day: "Monday",
          lessonType: "Lecture",
          size: 400,
          covidZone: "A",
        },
      ],
    },
    {
      semester: 2,
      timetable: [
        {
          classNo: "1",
          startTime: "1000",
          endTime: "1200",
          weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
          venue: "I3-AUD",
          day: "Monday",
          lessonType: "Lecture",
          size: 300,
          covidZone: "A",
        },
        {
          classNo: "2",
          startTime: "0800",
          endTime: "1000",
          weeks: { start: "2027-01-12", end: "2027-04-13", weekInterval: 1 },
          venue: "LT2",
          day: "Tuesday",
          lessonType: "Lecture",
          size: 300,
          covidZone: "A",
        },
        {
          classNo: "05",
          startTime: "0900",
          endTime: "1000",
          weeks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
          venue: "COM1-0203",
          day: "Wednesday",
          lessonType: "Tutorial",
          size: 25,
          covidZone: "B",
        },
        {
          classNo: "12",
          startTime: "1000",
          endTime: "1100",
          weeks: [1, 2, 3],
          venue: "COM1-0201",
          day: "Thursday",
          lessonType: "Tutorial",
          size: 25,
          covidZone: "B",
        },
        {
          classNo: "12",
          startTime: "1400",
          endTime: "1600",
          weeks: [1, 3, 5, 7, 9, 11],
          venue: "SOC1-01",
          day: "Friday",
          lessonType: "Laboratory",
          size: 20,
          covidZone: "B",
        },
        {
          classNo: "03",
          startTime: "1500",
          endTime: "1600",
          weeks: [1, 2, 4],
          venue: "",
          day: "Thursday",
          lessonType: "Recitation",
          size: 30,
          covidZone: "B",
        },
        {
          classNo: "G04",
          startTime: "1600",
          endTime: "1800",
          weeks: [1, 2, 3, 4],
          venue: "UTSRC-LT51",
          day: "Friday",
          lessonType: "Sectional Teaching",
          size: 60,
          covidZone: "B",
        },
        {
          classNo: "01",
          startTime: "1800",
          endTime: "2000",
          weeks: [1, 2, 3],
          venue: "BIZ2-0300",
          day: "Monday",
          lessonType: "Workshop",
          size: 40,
          covidZone: "B",
        },
        {
          classNo: "9",
          startTime: "1900",
          endTime: "2100",
          weeks: [1, 2],
          venue: "ONLINE",
          day: "Saturday",
          lessonType: "Self-Study",
          size: 10,
          covidZone: "C",
        },
      ],
    },
  ],
};

describe("ABBR_TO_LESSON_TYPE", () => {
  it("maps every share-link abbreviation", () => {
    expect(ABBR_TO_LESSON_TYPE).toMatchObject({
      LEC: "Lecture",
      DLEC: "Lecture",
      PLEC: "Lecture",
      TUT: "Tutorial",
      TUT2: "Tutorial",
      PTUT: "Tutorial",
      LAB: "Laboratory",
      REC: "Recitation",
      SEC: "Sectional Teaching",
      SEM: "Seminar-Style Module Class",
      WS: "Workshop",
    });
  });
});

describe("parseNusmodsShareUrl", () => {
  it("parses the canonical share link", () => {
    const url =
      "https://nusmods.com/timetable/sem-2/share?CS2040S=LEC:1,TUT:05,REC:03&CS2100=LEC:1,TUT:12,LAB:12&ES2660=SEC:G04";
    expect(parseNusmodsShareUrl(url)).toEqual({
      semester: 2,
      selections: {
        CS2040S: { Lecture: "1", Tutorial: "05", Recitation: "03" },
        CS2100: { Lecture: "1", Tutorial: "12", Laboratory: "12" },
        ES2660: { "Sectional Teaching": "G04" },
      },
    });
  });

  it("maps semester paths sem-1, sem-2, st-i and st-ii", () => {
    expect(
      parseNusmodsShareUrl("https://nusmods.com/timetable/sem-1/share?CS2040S=LEC:1")?.semester,
    ).toBe(1);
    expect(
      parseNusmodsShareUrl("https://nusmods.com/timetable/sem-2/share?CS2040S=LEC:1")?.semester,
    ).toBe(2);
    expect(
      parseNusmodsShareUrl("https://nusmods.com/timetable/st-i/share?CS2040S=LEC:1")?.semester,
    ).toBe(3);
    expect(
      parseNusmodsShareUrl("https://nusmods.com/timetable/st-ii/share?CS2040S=LEC:1")?.semester,
    ).toBe(4);
  });

  it("accepts the newer semicolon/parentheses style", () => {
    expect(
      parseNusmodsShareUrl(
        "https://nusmods.com/timetable/sem-2/share?CS2040S=LEC:(0);TUT:(5)",
      ),
    ).toEqual({
      semester: 2,
      selections: { CS2040S: { Lecture: "0", Tutorial: "5" } },
    });
  });

  it("accepts mixed separators and parentheses", () => {
    expect(
      parseNusmodsShareUrl(
        "https://nusmods.com/timetable/sem-1/share?CS2040S=LEC:1;TUT:05,REC:(03)",
      ),
    ).toEqual({
      semester: 1,
      selections: { CS2040S: { Lecture: "1", Tutorial: "05", Recitation: "03" } },
    });
  });

  it("maps all supported abbreviations including DLEC/PLEC/PTUT/TUT2/SEM/WS", () => {
    const url =
      "https://nusmods.com/timetable/sem-2/share?AA1000=DLEC:1&BB2000=PLEC:2&CC3000=PTUT:3&DD4000=TUT2:4&EE5000=SEM:5&FF6000=WS:6";
    expect(parseNusmodsShareUrl(url)).toEqual({
      semester: 2,
      selections: {
        AA1000: { Lecture: "1" },
        BB2000: { Lecture: "2" },
        CC3000: { Tutorial: "3" },
        DD4000: { Tutorial: "4" },
        EE5000: { "Seminar-Style Module Class": "5" },
        FF6000: { Workshop: "6" },
      },
    });
  });

  it("ignores params without ':' values such as hidden and ta", () => {
    const url =
      "https://nusmods.com/timetable/sem-2/share?CS2040S=LEC:1&hidden=CS2100&ta=abc123&CS2100=TUT:12";
    expect(parseNusmodsShareUrl(url)).toEqual({
      semester: 2,
      selections: {
        CS2040S: { Lecture: "1" },
        CS2100: { Tutorial: "12" },
      },
    });
  });

  it("handles URL-encoded query values and lowercase module codes", () => {
    const url =
      "https://nusmods.com/timetable/sem-2/share?cs2040s=LEC%3A1%2CTUT%3A05";
    expect(parseNusmodsShareUrl(url)).toEqual({
      semester: 2,
      selections: { CS2040S: { Lecture: "1", Tutorial: "05" } },
    });
  });

  it("returns empty selections for a share URL with no modules", () => {
    expect(parseNusmodsShareUrl("https://nusmods.com/timetable/sem-2/share")).toEqual({
      semester: 2,
      selections: {},
    });
  });

  it("tolerates trailing slash, hash, query order and missing scheme", () => {
    expect(
      parseNusmodsShareUrl(
        "https://nusmods.com/timetable/sem-1/share/?CS2040S=LEC:1#timetable",
      ),
    ).toEqual({ semester: 1, selections: { CS2040S: { Lecture: "1" } } });
    expect(
      parseNusmodsShareUrl("nusmods.com/timetable/sem-2/share?CS2040S=LEC:1"),
    ).toEqual({ semester: 2, selections: { CS2040S: { Lecture: "1" } } });
  });

  it("ignores unknown abbreviations and empty class numbers", () => {
    expect(
      parseNusmodsShareUrl(
        "https://nusmods.com/timetable/sem-2/share?CS2040S=XYZ:1,LEC:,TUT:05",
      ),
    ).toEqual({ semester: 2, selections: { CS2040S: { Tutorial: "05" } } });
  });

  it("returns null for invalid or non-timetable URLs", () => {
    expect(parseNusmodsShareUrl("")).toBeNull();
    expect(parseNusmodsShareUrl("not a url at all")).toBeNull();
    expect(parseNusmodsShareUrl("https://nusmods.com/timetable")).toBeNull();
    expect(parseNusmodsShareUrl("https://nusmods.com/timetable/sem-9/share?CS2040S=LEC:1")).toBeNull();
    expect(parseNusmodsShareUrl("https://nusmods.com/modules/CS2040S")).toBeNull();
  });
});

describe("mapNusmodsModule", () => {
  it("maps the selected lecture and tutorial (with numeric classNo matching 5 == 05)", () => {
    const dto = mapNusmodsModule(CS2040S_JSON, 2, { Lecture: "1", Tutorial: "5" });
    expect(dto.code).toBe("CS2040S");
    expect(dto.title).toBe("Data Structures and Algorithms");
    expect(dto.credits).toBe(4);
    expect(dto.lessons).toHaveLength(2);

    expect(dto.lessons[0]).toEqual({
      moduleCode: "CS2040S",
      lessonType: "Lecture",
      classNo: "1",
      day: 1,
      start: "10:00",
      end: "12:00",
      venue: "I3-AUD",
      weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    });
    expect(dto.lessons[1]).toEqual({
      moduleCode: "CS2040S",
      lessonType: "Tutorial",
      classNo: "05",
      day: 3,
      start: "09:00",
      end: "10:00",
      venue: "COM1-0203",
      weeks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    });
  });

  it("defaults non-array (date-range) weeks to 1..13 and matches '02' with '2'", () => {
    const dto = mapNusmodsModule(CS2040S_JSON, 2, { Lecture: "02" });
    expect(dto.lessons).toHaveLength(1);
    expect(dto.lessons[0]).toMatchObject({
      classNo: "2",
      day: 2,
      start: "08:00",
      end: "10:00",
      venue: "LT2",
      weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    });
  });

  it("maps all lesson types and weekdays; classNo comparison is case-insensitive", () => {
    const dto = mapNusmodsModule(CS2040S_JSON, 2, {
      Tutorial: "12",
      Laboratory: "12",
      Recitation: "03",
      "Sectional Teaching": "g04",
      Workshop: "1",
    });
    expect(dto.lessons).toHaveLength(5);
    const byType = Object.fromEntries(dto.lessons.map((l) => [l.lessonType, l]));

    expect(byType.Tutorial).toMatchObject({
      classNo: "12",
      day: 4,
      start: "10:00",
      end: "11:00",
      venue: "COM1-0201",
      weeks: [1, 2, 3],
    });
    expect(byType.Laboratory).toMatchObject({
      classNo: "12",
      day: 5,
      start: "14:00",
      end: "16:00",
      venue: "SOC1-01",
      weeks: [1, 3, 5, 7, 9, 11],
    });
    expect(byType.Recitation).toMatchObject({
      classNo: "03",
      day: 4,
      start: "15:00",
      end: "16:00",
      venue: "",
      weeks: [1, 2, 4],
    });
    expect(byType["Sectional Teaching"]).toMatchObject({
      classNo: "G04",
      day: 5,
      start: "16:00",
      end: "18:00",
      venue: "UTSRC-LT51",
      weeks: [1, 2, 3, 4],
    });
    expect(byType.Workshop).toMatchObject({
      classNo: "01",
      day: 1,
      start: "18:00",
      end: "20:00",
      venue: "BIZ2-0300",
      weeks: [1, 2, 3],
    });
  });

  it("maps lessonType strings outside the union to Other", () => {
    const dto = mapNusmodsModule(CS2040S_JSON, 2, { Other: "9" });
    expect(dto.lessons).toHaveLength(1);
    expect(dto.lessons[0]).toEqual({
      moduleCode: "CS2040S",
      lessonType: "Other",
      classNo: "9",
      day: 6,
      start: "19:00",
      end: "21:00",
      venue: "ONLINE",
      weeks: [1, 2],
    });
  });

  it("selects only the timetable for the requested semester", () => {
    const sem1 = mapNusmodsModule(CS2040S_JSON, 1, { Lecture: "1" });
    expect(sem1.lessons).toHaveLength(1);
    expect(sem1.lessons[0]).toMatchObject({
      venue: "LT1",
      start: "08:00",
      end: "10:00",
      weeks: [1, 2, 3],
    });

    const sem3 = mapNusmodsModule(CS2040S_JSON, 3, { Lecture: "1" });
    expect(sem3.lessons).toEqual([]);
  });

  it("returns no lessons for empty selection, unmatched classNo or unknown key", () => {
    expect(mapNusmodsModule(CS2040S_JSON, 2, {}).lessons).toEqual([]);
    expect(mapNusmodsModule(CS2040S_JSON, 2, { Lecture: "99" }).lessons).toEqual([]);
    expect(mapNusmodsModule(CS2040S_JSON, 2, { NotAType: "1" }).lessons).toEqual([]);
    // Not selected lesson types are excluded even if selection has others
    expect(mapNusmodsModule(CS2040S_JSON, 2, { Lecture: "1" }).lessons.map((l) => l.lessonType)).toEqual(["Lecture"]);
  });

  it("also accepts abbreviation keys in the selection map", () => {
    const dto = mapNusmodsModule(CS2040S_JSON, 2, { LEC: "1", TUT: "05" });
    expect(dto.lessons.map((l) => l.lessonType)).toEqual(["Lecture", "Tutorial"]);
  });

  it("handles numeric moduleCredit and missing credit", () => {
    const numeric = mapNusmodsModule({ ...CS2040S_JSON, moduleCredit: 4 }, 2, {});
    expect(numeric.credits).toBe(4);
    const missing = mapNusmodsModule({ moduleCode: "XX1000", title: "Test" }, 2, {});
    expect(missing.credits).toBeNull();
    expect(missing.lessons).toEqual([]);
  });

  it("handles malformed payloads defensively", () => {
    expect(mapNusmodsModule(null, 2, { Lecture: "1" })).toEqual({
      code: "",
      title: "",
      credits: null,
      lessons: [],
    });
    expect(mapNusmodsModule("nope", 2, {})).toEqual({
      code: "",
      title: "",
      credits: null,
      lessons: [],
    });
    expect(mapNusmodsModule({ moduleCode: "CS2040S", semesterData: "bad" }, 2, {})).toEqual({
      code: "CS2040S",
      title: "",
      credits: null,
      lessons: [],
    });
  });

  it("does not mutate the input fixture", () => {
    const snapshot = JSON.stringify(CS2040S_JSON);
    mapNusmodsModule(CS2040S_JSON, 2, { Lecture: "1", Tutorial: "05" });
    expect(JSON.stringify(CS2040S_JSON)).toBe(snapshot);
  });
});
