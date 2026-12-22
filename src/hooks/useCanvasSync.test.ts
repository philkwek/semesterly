import { describe, expect, it } from "vitest";
import { sanitizeCourseMap, withAutoMatches } from "@/hooks/useCanvasSync";
import type { Module } from "@/lib/types";

const module_: Module = {
  id: "mod-a",
  semesterId: "sem-1",
  code: "CS2040S",
  name: "Data Structures",
  color: "blue",
  archived: false,
  createdAt: "2026-12-01T00:00:00+08:00",
};
const course = { id: 1, name: "Data Structures", courseCode: "CS2040S", moduleCode: "CS2040S" };

describe("course map", () => {
  it("keeps the not linked marker and never links that course again", () => {
    const map = sanitizeCourseMap({ "1": "", "2": "deleted" }, new Set(["mod-a"]));
    expect(map).toEqual({ "1": "" });
    expect(withAutoMatches([course], [module_], map)).toEqual({ "1": "" });
  });
});
