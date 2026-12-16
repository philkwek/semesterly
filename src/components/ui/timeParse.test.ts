import { describe, expect, it } from "vitest";
import { formatTime12h, minutesToTime, parseTimeInput, timeToMinutes } from "./timeParse";

describe("parseTimeInput", () => {
  it.each([
    ["930pm", "21:30"],
    ["9:30pm", "21:30"],
    ["9:30 PM", "21:30"],
    ["21:30", "21:30"],
    ["9 pm", "21:00"],
    ["23:59", "23:59"],
    ["9.30pm", "21:30"],
    ["9 p.m.", "21:00"],
    ["12am", "00:00"],
    ["12 pm", "12:00"],
    ["12:30am", "00:30"],
    ["12:30pm", "12:30"],
    ["0900", "09:00"],
    ["930", "09:30"],
    ["2130", "21:30"],
    ["9", "09:00"],
    ["0:00", "00:00"],
    ["  21:30  ", "21:30"],
  ])("parses %j to %s", (input, expected) => {
    expect(parseTimeInput(input)).toBe(expected);
  });

  it.each([
    "",
    "   ",
    "25:00",
    "9:60",
    "13pm",
    "0pm",
    "2400",
    "1260",
    "abc",
    "12345",
    "9:5",
    "9:30pmx",
  ])("rejects %j", (input) => {
    expect(parseTimeInput(input)).toBeNull();
  });
});

describe("formatTime12h", () => {
  it.each([
    ["21:30", "9:30 PM"],
    ["00:00", "12:00 AM"],
    ["09:05", "9:05 AM"],
    ["12:00", "12:00 PM"],
    ["23:59", "11:59 PM"],
    ["", ""],
    ["25:00", ""],
  ])("formats %j as %j", (value, expected) => {
    expect(formatTime12h(value)).toBe(expected);
  });
});

describe("time helpers", () => {
  it("converts between HH:mm and minutes", () => {
    expect(timeToMinutes("21:30")).toBe(1290);
    expect(timeToMinutes("9:30")).toBe(570);
    expect(timeToMinutes("")).toBeNull();
    expect(timeToMinutes("24:00")).toBeNull();
    expect(minutesToTime(1290)).toBe("21:30");
    expect(minutesToTime(1439)).toBe("23:59");
  });
});
