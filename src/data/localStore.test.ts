import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AutomationRule, CanvasPendingItem, ClassSlot, Module, Note, Semester, Task } from "@/lib/types";
import { DEFAULT_SETTINGS } from "./contract";
import type { BackendData } from "./backend";
import { LocalBackend, STORAGE_KEY } from "./localStore";
import { cascadeModule, cascadeSemester, excludeAutomationOccurrence } from "./cascade";

// ---------- in-memory localStorage stub ----------

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key) ?? null : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

let storage: MemoryStorage;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

beforeEach(() => {
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  if (originalLocalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
  } else {
    Object.defineProperty(globalThis, "localStorage", {
      value: undefined,
      configurable: true,
      writable: true,
    });
  }
});

// ---------- fixtures ----------

const NOW = "2027-01-01T00:00:00+08:00";

function makeSemester(overrides: Partial<Semester> = {}): Semester {
  return {
    id: "sem-1",
    name: "AY26/27 Sem 2",
    school: "NUS",
    startDate: "2027-01-11",
    teachingWeeks: 13,
    recessAfterWeek: 6,
    hasReadingWeek: true,
    examWeeks: 2,
    createdAt: NOW,
    ...overrides,
  };
}

function makeModule(overrides: Partial<Module> = {}): Module {
  return {
    id: "mod-1",
    semesterId: "sem-1",
    code: "CS2040S",
    name: "Data Structures and Algorithms",
    color: "blue",
    archived: false,
    createdAt: NOW,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    semesterId: "sem-1",
    moduleId: "mod-1",
    title: "Task",
    notes: "",
    kind: "assignment",
    status: "todo",
    priority: 2,
    due: "2027-02-01T23:59:00+08:00",
    allDay: false,
    subtasks: [],
    source: "manual",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeRule(overrides: Partial<AutomationRule> = {}): AutomationRule {
  return {
    id: "rule-1",
    semesterId: "sem-1",
    moduleId: "mod-1",
    enabled: true,
    titleTemplate: "Watch {code} lecture {week}",
    kind: "lecture",
    priority: 3,
    notes: "",
    weeks: [1, 2, 3],
    days: [1],
    dueTime: "23:59",
    excludedKeys: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeSlot(overrides: Partial<ClassSlot> = {}): ClassSlot {
  return {
    id: "slot-1",
    semesterId: "sem-1",
    moduleId: "mod-1",
    lessonType: "Lecture",
    classNo: "1",
    day: 1,
    start: "10:00",
    end: "12:00",
    venue: "LT19",
    weeks: [1, 2, 3],
    source: "manual",
    createdAt: NOW,
    ...overrides,
  };
}

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: "note-1",
    semesterId: "sem-1",
    moduleId: "mod-1",
    kind: "note",
    title: "Note",
    body: "Body",
    week: null,
    taskIds: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function readFresh(): BackendData {
  const backend = new LocalBackend();
  const emissions: BackendData[] = [];
  const unsubscribe = backend.subscribe((data) => emissions.push(data));
  unsubscribe();
  expect(emissions.length).toBeGreaterThan(0);
  return emissions[emissions.length - 1];
}

// ---------- localStore ----------

describe("LocalBackend", () => {
  it("emits default data immediately on subscribe", () => {
    const backend = new LocalBackend();
    const emissions: BackendData[] = [];
    const unsubscribe = backend.subscribe((data) => emissions.push(data));

    expect(emissions).toHaveLength(1);
    expect(emissions[0].semesters).toEqual([]);
    expect(emissions[0].modules).toEqual([]);
    expect(emissions[0].tasks).toEqual([]);
    expect(emissions[0].rules).toEqual([]);
    expect(emissions[0].slots).toEqual([]);
    expect(emissions[0].notes).toEqual([]);
    expect(emissions[0].settings).toEqual(DEFAULT_SETTINGS);

    unsubscribe();
  });

  it("notifies asynchronously via microtask after a write and persists under semesterly:v1", async () => {
    const backend = new LocalBackend();
    const emissions: BackendData[] = [];
    const unsubscribe = backend.subscribe((data) => emissions.push(data));
    emissions.length = 0;

    const pending = backend.put("semesters", { ...makeSemester() });
    expect(emissions).toHaveLength(0); // not synchronous

    await pending;
    await Promise.resolve();
    expect(emissions.length).toBeGreaterThanOrEqual(1);
    expect(emissions[emissions.length - 1].semesters.map((s) => s.id)).toEqual(["sem-1"]);

    const raw = storage.getItem(STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual([
      "canvasPending",
      "modules",
      "notes",
      "rules",
      "semesters",
      "settings",
      "slots",
      "tasks",
    ]);

    // A new instance round-trips the persisted data.
    const fresh = readFresh();
    expect(fresh.semesters).toHaveLength(1);
    expect(fresh.semesters[0].name).toBe("AY26/27 Sem 2");

    unsubscribe();
  });

  it("supports putMany, updating put, remove and removeMany round-trips", async () => {
    const backend = new LocalBackend();
    await backend.putMany("tasks", [
      { ...makeTask({ id: "t1", title: "First" }) },
      { ...makeTask({ id: "t2", title: "Second" }) },
    ]);
    await backend.put("tasks", { ...makeTask({ id: "t1", title: "First (edited)" }) });
    await backend.remove("tasks", "t2");

    await backend.putMany("slots", [
      { ...makeSlot({ id: "s1" }) },
      { ...makeSlot({ id: "s2" }) },
      { ...makeSlot({ id: "s3" }) },
    ]);
    await backend.removeMany("slots", ["s1", "s3"]);
    await backend.removeMany("slots", []); // no-op

    const fresh = readFresh();
    expect(fresh.tasks).toHaveLength(1);
    expect(fresh.tasks[0].id).toBe("t1");
    expect(fresh.tasks[0].title).toBe("First (edited)");
    expect(fresh.slots.map((s) => s.id)).toEqual(["s2"]);
  });

  it("putSettings persists settings merged over defaults", async () => {
    const backend = new LocalBackend();
    await backend.putSettings({
      ...DEFAULT_SETTINGS,
      activeSemesterId: "sem-1",
      canvas: { ...DEFAULT_SETTINGS.canvas, token: "tok-1", includeEvents: false },
    });

    const fresh = readFresh();
    expect(fresh.settings.activeSemesterId).toBe("sem-1");
    expect(fresh.settings.canvas.token).toBe("tok-1");
    expect(fresh.settings.canvas.includeEvents).toBe(false);
    expect(fresh.settings.canvas.baseUrl).toBe(DEFAULT_SETTINGS.canvas.baseUrl);
    expect(fresh.settings.showWeekends).toBe(DEFAULT_SETTINGS.showWeekends);
    expect("theme" in fresh.settings).toBe(false);
  });

  it("deep-merges the canvas settings of a partial/legacy stored blob over defaults", () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        settings: { theme: "dark", canvas: { token: "tok-2", courseMap: { "101": "mod-1" } } },
      }),
    );

    const fresh = readFresh();
    expect("theme" in fresh.settings).toBe(false);
    expect(fresh.settings.activeSemesterId).toBeNull();
    expect(fresh.settings.showWeekends).toBe(DEFAULT_SETTINGS.showWeekends);
    expect(fresh.settings.notifyMinutesBefore).toBe(DEFAULT_SETTINGS.notifyMinutesBefore);
    expect(fresh.settings.onboarded).toBe(false);
    expect(fresh.settings.canvas.baseUrl).toBe(DEFAULT_SETTINGS.canvas.baseUrl);
    expect(fresh.settings.canvas.token).toBe("tok-2");
    expect(fresh.settings.canvas.includeEvents).toBe(DEFAULT_SETTINGS.canvas.includeEvents);
    expect(fresh.settings.canvas.courseMap).toEqual({ "101": "mod-1" });
    expect(fresh.semesters).toEqual([]);
  });

  it("migrates legacy reminder settings and normalises task reminders on read", () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        settings: { notifyMinutesBefore: 60 },
        tasks: [
          {
            ...makeTask({ id: "t-valid" }),
            reminder: {
              mode: "custom",
              items: [{ type: "before", minutes: 30 }, { type: "nope" }],
            },
          },
          {
            ...makeTask({ id: "t-invalid" }),
            reminder: { mode: "bogus", items: [] },
          },
        ],
      }),
    );

    const fresh = readFresh();
    expect(fresh.settings.reminders.assignment).toEqual({ enabled: true, offsets: [60] });
    expect(fresh.settings.reminders.event).toEqual({ enabled: false, offsets: [60] });
    expect(fresh.tasks).toHaveLength(2);
    expect(fresh.tasks[0].reminder).toEqual({
      mode: "custom",
      items: [{ type: "before", minutes: 30 }],
    });
    expect("reminder" in fresh.tasks[1]).toBe(false);
  });

  it("falls back to defaults when stored JSON is malformed", () => {
    storage.setItem(STORAGE_KEY, "{not valid json");
    const fresh = readFresh();
    expect(fresh.semesters).toEqual([]);
    expect(fresh.settings).toEqual(DEFAULT_SETTINGS);
  });

  it("replaceAll overwrites all collections and settings", async () => {
    const backend = new LocalBackend();
    await backend.put("semesters", { ...makeSemester({ id: "old-sem" }) });

    const replacement: BackendData = {
      semesters: [makeSemester({ id: "new-sem", name: "New Semester" })],
      modules: [makeModule({ id: "new-mod", semesterId: "new-sem" })],
      tasks: [makeTask({ id: "new-task", semesterId: "new-sem", moduleId: "new-mod" })],
      rules: [makeRule({ id: "new-rule", semesterId: "new-sem", moduleId: "new-mod" })],
      slots: [makeSlot({ id: "new-slot", semesterId: "new-sem", moduleId: "new-mod" })],
      canvasPending: [],
      notes: [makeNote({ id: "new-note", semesterId: "new-sem", moduleId: "new-mod" })],
      settings: { ...DEFAULT_SETTINGS, activeSemesterId: "new-sem" },
    };

    await backend.replaceAll(replacement);

    const fresh = readFresh();
    expect(fresh.semesters.map((s) => s.id)).toEqual(["new-sem"]);
    expect(fresh.modules.map((m) => m.id)).toEqual(["new-mod"]);
    expect(fresh.tasks.map((t) => t.id)).toEqual(["new-task"]);
    expect(fresh.rules.map((r) => r.id)).toEqual(["new-rule"]);
    expect(fresh.slots.map((s) => s.id)).toEqual(["new-slot"]);
    expect(fresh.canvasPending).toEqual([]);
    expect(fresh.notes.map((n) => n.id)).toEqual(["new-note"]);
    expect("theme" in fresh.settings).toBe(false);
    expect(fresh.settings.activeSemesterId).toBe("new-sem");
  });

  it("round-trips canvasPending items across a reload", async () => {
    const item: CanvasPendingItem = {
      id: "canvas_assignment_42",
      ref: "canvas:assignment:42",
      courseId: 1001,
      semesterId: "sem-1",
      moduleId: "mod-1",
      title: "Problem Set 5",
      notes: "",
      kind: "assignment",
      priority: 3,
      due: "2027-02-01T23:59:00+08:00",
      allDay: false,
      submitted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const backend = new LocalBackend();
    await backend.put("canvasPending", { ...item });

    const fresh = readFresh();
    expect(fresh.canvasPending).toHaveLength(1);
    expect(fresh.canvasPending[0]).toEqual(item);
  });

  it("reads an empty canvasPending list when stored data has no such key", () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ semesters: [makeSemester()], settings: {} }),
    );
    const fresh = readFresh();
    expect(fresh.canvasPending).toEqual([]);
  });

  it("round-trips notes across a reload", async () => {
    const pad = makeNote({
      id: "pad-mod-1",
      kind: "pad",
      title: "",
      body: "## Grading\n- PS: 20%",
      week: null,
      taskIds: [],
    });
    const note = makeNote({
      id: "note-2",
      title: "Cheat sheet",
      body: "- AVL rotations",
      week: 6,
      taskIds: ["task-1"],
    });
    const backend = new LocalBackend();
    await backend.put("notes", { ...pad });
    await backend.put("notes", { ...note });

    const fresh = readFresh();
    expect(fresh.notes).toEqual([pad, note]);
  });

  it("reads an empty notes list when stored data has no such key", () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ semesters: [makeSemester()], settings: {} }),
    );
    const fresh = readFresh();
    expect(fresh.notes).toEqual([]);
  });

  it("rejects writes when storage fails but keeps them in memory", async () => {
    class FailingStorage extends MemoryStorage {
      setItem(): void {
        throw new Error("QuotaExceededError");
      }
    }
    Object.defineProperty(globalThis, "localStorage", {
      value: new FailingStorage(),
      configurable: true,
      writable: true,
    });

    const backend = new LocalBackend();
    const emissions: BackendData[] = [];
    const unsubscribe = backend.subscribe((data) => emissions.push(data));
    emissions.length = 0;

    await expect(backend.put("tasks", { ...makeTask() })).rejects.toThrow(/storage/i);
    const note = makeNote();
    await expect(backend.put("notes", { ...note })).rejects.toThrow(/storage/i);
    await Promise.resolve();

    const last = emissions[emissions.length - 1];
    expect(last.tasks.map((t) => t.id)).toEqual(["task-1"]);
    expect(last.notes).toEqual([note]);
    unsubscribe();
  });
});

describe("LocalBackend writes", () => {
  class FullStorage extends MemoryStorage {
    full = false;
    setItem(key: string, value: string): void {
      if (this.full) throw new Error("QuotaExceededError");
      super.setItem(key, value);
    }
  }
  const useStorage = (value: Storage) =>
    Object.defineProperty(globalThis, "localStorage", { value, configurable: true, writable: true });
  const read = () => {
    let data: BackendData | undefined;
    new LocalBackend().subscribe((next) => (data = next))();
    return data!;
  };

  it("does not drop another tab's writes", async () => {
    const a = new LocalBackend();
    const b = new LocalBackend();
    await a.put("tasks", { ...makeTask({ id: "1" }) });
    await b.put("tasks", { ...makeTask({ id: "2" }) });
    await a.put("tasks", { ...makeTask({ id: "3" }) });
    expect(read().tasks.map((t) => t.id)).toEqual(["1", "2", "3"]);
  });

  it("keeps unsaved changes in memory until storage works again", async () => {
    const full = new FullStorage();
    useStorage(full);
    const backend = new LocalBackend();
    full.full = true;
    await expect(backend.putMany("tasks", [{ ...makeTask({ id: "1" }) }])).rejects.toThrow(/storage/i);
    await expect(backend.putSettings(DEFAULT_SETTINGS)).rejects.toThrow(/storage/i);
    full.full = false;
    await backend.put("tasks", { ...makeTask({ id: "2" }) });
    expect(read().tasks.map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("leaves the old data when replaceAll cannot be stored", async () => {
    const full = new FullStorage();
    useStorage(full);
    const backend = new LocalBackend();
    await backend.put("tasks", { ...makeTask({ id: "old" }) });
    full.full = true;
    await expect(backend.replaceAll({ ...read(), tasks: [] })).rejects.toThrow(/storage/i);
    full.full = false;
    await backend.put("tasks", { ...makeTask({ id: "new" }) });
    expect(read().tasks.map((t) => t.id)).toEqual(["old", "new"]);
  });

  it("patchNote writes only the given fields and never recreates a note", async () => {
    const a = new LocalBackend();
    const b = new LocalBackend();
    await a.put("notes", { ...makeNote() });
    const id = makeNote().id;
    await a.patchNote(id, { title: "from a" });
    await b.patchNote(id, { body: "from b" });
    expect(read().notes[0]).toMatchObject({ title: "from a", body: "from b" });
    await a.remove("notes", id);
    await b.patchNote(id, { body: "again" });
    expect(read().notes).toEqual([]);
  });

  it("is always synced", () => {
    let synced: boolean | undefined;
    new LocalBackend().subscribe((data) => (synced = data.synced))();
    expect(synced).toBe(true);
  });
});

// ---------- cascade ----------

describe("cascadeSemester", () => {
  const data = {
    semesters: [makeSemester({ id: "sem-1" }), makeSemester({ id: "sem-2" })],
    modules: [
      makeModule({ id: "mod-1", semesterId: "sem-1" }),
      makeModule({ id: "mod-2", semesterId: "sem-2" }),
    ],
    tasks: [
      makeTask({ id: "t-sem", semesterId: "sem-1", moduleId: null }),
      makeTask({ id: "t-mod", semesterId: "sem-1", moduleId: "mod-1" }),
      makeTask({ id: "t-orphan", semesterId: "sem-2", moduleId: "mod-1" }),
      makeTask({ id: "t-other", semesterId: "sem-2", moduleId: "mod-2" }),
    ],
    rules: [
      makeRule({ id: "r-sem", semesterId: "sem-1", moduleId: null }),
      makeRule({ id: "r-mod", semesterId: "sem-2", moduleId: "mod-1" }),
      makeRule({ id: "r-other", semesterId: "sem-2", moduleId: "mod-2" }),
    ],
    slots: [
      makeSlot({ id: "s-sem", semesterId: "sem-1", moduleId: "mod-1" }),
      makeSlot({ id: "s-orphan", semesterId: "sem-2", moduleId: "mod-1" }),
      makeSlot({ id: "s-other", semesterId: "sem-2", moduleId: "mod-2" }),
    ],
    notes: [
      makeNote({ id: "n-sem", semesterId: "sem-1", moduleId: "mod-9" }),
      makeNote({ id: "n-mod", semesterId: "sem-2", moduleId: "mod-1" }),
      makeNote({ id: "n-pad", semesterId: "sem-1", moduleId: "mod-1", kind: "pad", title: "" }),
      makeNote({ id: "n-other", semesterId: "sem-2", moduleId: "mod-2" }),
    ],
  };

  it("collects the semester, its modules, and all dependent tasks/rules/slots/notes", () => {
    const ids = cascadeSemester(data, "sem-1");
    expect(ids.semesters).toEqual(["sem-1"]);
    expect(ids.modules).toEqual(["mod-1"]);
    expect(ids.tasks.sort()).toEqual(["t-mod", "t-orphan", "t-sem"]);
    expect(ids.rules.sort()).toEqual(["r-mod", "r-sem"]);
    expect(ids.slots.sort()).toEqual(["s-orphan", "s-sem"]);
    expect(ids.notes.sort()).toEqual(["n-mod", "n-pad", "n-sem"]);
  });

  it("never deletes data belonging to another semester", () => {
    const ids = cascadeSemester(data, "sem-1");
    expect(ids.semesters).not.toContain("sem-2");
    expect(ids.modules).not.toContain("mod-2");
    expect(ids.tasks).not.toContain("t-other");
    expect(ids.rules).not.toContain("r-other");
    expect(ids.slots).not.toContain("s-other");
    expect(ids.notes).not.toContain("n-other");
  });

  it("returns empty dependency lists for an unknown semester", () => {
    const ids = cascadeSemester(data, "sem-missing");
    expect(ids).toEqual({
      semesters: ["sem-missing"],
      modules: [],
      tasks: [],
      rules: [],
      slots: [],
      notes: [],
    });
  });
});

describe("cascadeModule", () => {
  const data = {
    semesters: [makeSemester({ id: "sem-1" })],
    modules: [
      makeModule({ id: "mod-1", semesterId: "sem-1" }),
      makeModule({ id: "mod-2", semesterId: "sem-1" }),
    ],
    tasks: [
      makeTask({ id: "t-mod", semesterId: "sem-1", moduleId: "mod-1" }),
      makeTask({ id: "t-other-mod", semesterId: "sem-1", moduleId: "mod-2" }),
      makeTask({ id: "t-nomod", semesterId: "sem-1", moduleId: null }),
    ],
    rules: [
      makeRule({ id: "r-mod", semesterId: "sem-1", moduleId: "mod-1" }),
      makeRule({ id: "r-other", semesterId: "sem-1", moduleId: "mod-2" }),
    ],
    slots: [
      makeSlot({ id: "s-mod", semesterId: "sem-1", moduleId: "mod-1" }),
      makeSlot({ id: "s-other", semesterId: "sem-1", moduleId: "mod-2" }),
    ],
    notes: [
      makeNote({ id: "n-mod", semesterId: "sem-1", moduleId: "mod-1" }),
      makeNote({ id: "n-pad", semesterId: "sem-1", moduleId: "mod-1", kind: "pad", title: "" }),
      makeNote({ id: "n-other", semesterId: "sem-1", moduleId: "mod-2" }),
    ],
  };

  it("collects the module and its tasks, rules, slots and notes (including its pad) only", () => {
    const ids = cascadeModule(data, "mod-1");
    expect(ids.semesters).toEqual([]);
    expect(ids.modules).toEqual(["mod-1"]);
    expect(ids.tasks).toEqual(["t-mod"]);
    expect(ids.rules).toEqual(["r-mod"]);
    expect(ids.slots).toEqual(["s-mod"]);
    expect(ids.notes.sort()).toEqual(["n-mod", "n-pad"]);
    expect(ids.notes).not.toContain("n-other");
  });

  it("returns only the module id for an unknown module", () => {
    const ids = cascadeModule(data, "mod-missing");
    expect(ids).toEqual({
      semesters: [],
      modules: ["mod-missing"],
      tasks: [],
      rules: [],
      slots: [],
      notes: [],
    });
  });
});

describe("excludeAutomationOccurrence", () => {
  it("adds the occurrence key to the matching rule's excludedKeys without mutating the input", () => {
    const rule = makeRule({ id: "rule-1", excludedKeys: ["w1:d1"] });
    const task = makeTask({ source: "automation", sourceRef: "rule:rule-1:w3:d1" });

    const updated = excludeAutomationOccurrence(task, [rule]);
    expect(updated).not.toBeNull();
    expect(updated?.id).toBe("rule-1");
    expect(updated?.excludedKeys).toEqual(["w1:d1", "w3:d1"]);
    expect(updated?.titleTemplate).toBe(rule.titleTemplate);
    expect(rule.excludedKeys).toEqual(["w1:d1"]);
  });

  it("returns null when the occurrence key is already excluded", () => {
    const rule = makeRule({ id: "rule-1", excludedKeys: ["w3:d1"] });
    const task = makeTask({ source: "automation", sourceRef: "rule:rule-1:w3:d1" });
    expect(excludeAutomationOccurrence(task, [rule])).toBeNull();
  });

  it("returns null when the rule no longer exists", () => {
    const task = makeTask({ source: "automation", sourceRef: "rule:rule-404:w3:d1" });
    expect(excludeAutomationOccurrence(task, [makeRule({ id: "rule-1" })])).toBeNull();
    expect(excludeAutomationOccurrence(task, [])).toBeNull();
  });

  it("returns null for tasks that are not automation occurrences", () => {
    const rules = [makeRule({ id: "rule-1" })];
    expect(excludeAutomationOccurrence(makeTask({ sourceRef: "canvas:assignment:123" }), rules)).toBeNull();
    expect(excludeAutomationOccurrence(makeTask({ sourceRef: null }), rules)).toBeNull();
    expect(excludeAutomationOccurrence(makeTask({ sourceRef: "" }), rules)).toBeNull();
    expect(excludeAutomationOccurrence(makeTask({ sourceRef: "rule:rule-1:" }), rules)).toBeNull();
  });
});
