import { describe, expect, it } from "vitest";
import { parseBackupData } from "./backup";
import { buildDemoData } from "./demoSeed";
import { normalizeTask } from "./backend";

const demo = () => JSON.parse(JSON.stringify(buildDemoData(new Date("2027-02-10T12:00:00+08:00"))));
const empty = { semesters: [], modules: [], tasks: [], rules: [], slots: [] };

describe("parseBackupData", () => {
  it("accepts a current export unchanged", () => {
    const data = demo();
    const { settings, ...collections } = data;
    void settings;
    expect(parseBackupData(data)).toEqual({
      ...collections,
      tasks: collections.tasks.map(normalizeTask),
    });
  });

  it("accepts older backups without notes or Canvas items and fills defaults", () => {
    const result = parseBackupData({
      ...empty,
      tasks: [{ id: "t", semesterId: "s", title: "Essay" }],
    });
    expect(result.notes).toEqual([]);
    expect(result.canvasPending).toEqual([]);
    expect(result.tasks[0]).toMatchObject({ subtasks: [], notes: "", due: null, kind: "todo" });
  });

  it.each([
    ["semesters", { id: "s" }],
    ["modules", { id: "m", semesterId: "s" }],
    ["tasks", { id: "t", semesterId: "s" }],
    ["tasks", { id: "t", semesterId: "s", title: "x", due: "soon" }],
    ["rules", { id: "r", semesterId: "s" }],
    ["slots", { id: "c", semesterId: "s", moduleId: "m" }],
    ["notes", { id: "n" }],
    ["tasks", { id: "", semesterId: "s", title: "x" }],
    ["tasks", { id: "a/b", semesterId: "s", title: "x" }],
  ])("rejects a broken entry in %s: %o", (name, entry) => {
    expect(() => parseBackupData({ ...empty, [name]: [entry] })).toThrow(/^Invalid backup: /);
  });
});
