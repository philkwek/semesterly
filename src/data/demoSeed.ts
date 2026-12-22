// Local-development demo data: one realistic, in-progress semester whose dates
// are generated relative to "now" so the Today and Calendar screens always have
// classes, overdue work, due-today work and upcoming deadlines.

import type {
  AutomationRule,
  CanvasPendingItem,
  ClassSlot,
  ISODateTime,
  LessonType,
  Module,
  ModuleColor,
  Note,
  Priority,
  Semester,
  Subtask,
  Task,
  TaskKind,
  TaskStatus,
  Weekday,
} from "@/lib/types";
import type { BackendData } from "./backend";
import { mergeSettings } from "./backend";
import { defaultReminderByKind } from "@/lib/reminderSettings";
import { dateForTeachingWeekday, guessNusSemester } from "@/lib/academic";
import {
  addDays,
  combineDateTime,
  startOfDay,
  startOfISOWeek,
  toISODate,
} from "@/lib/dates";
import { idFromSourceRef } from "@/lib/id";
import { padId } from "@/lib/notes";
import { occurrenceKey, renderTitle, ruleSourceRef } from "@/lib/recurrence";

/**
 * True while running `next dev` unless explicitly opted out. Production builds
 * and unit tests never seed demo data.
 */
export function isLocalDemoMode(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_USE_FIREBASE_IN_DEV !== "1"
  );
}

const SEMESTER_ID = "demo-sem-1";
const MOD = {
  cs2040s: "demo-mod-cs2040s",
  cs2103t: "demo-mod-cs2103t",
  ma1521: "demo-mod-ma1521",
  gea1000: "demo-mod-gea1000",
  is1108: "demo-mod-is1108",
} as const;

const RULE = {
  cs2040sLecture: "demo-rule-cs2040s-lecture",
  cs2040sTutorial: "demo-rule-cs2040s-tutorial",
  cs2103tLecture: "demo-rule-cs2103t-lecture",
} as const;

const SLOT = {
  cs2040sLecture: "demo-slot-cs2040s-lecture",
  cs2040sTutorial: "demo-slot-cs2040s-tutorial",
  cs2103tLecture: "demo-slot-cs2103t-lecture",
} as const;

function weeks(from: number, to: number): number[] {
  const out: number[] = [];
  for (let w = from; w <= to; w += 1) out.push(w);
  return out;
}

interface ModuleSeed {
  id: string;
  code: string;
  name: string;
  color: ModuleColor;
  emoji: string;
  credits: number;
  canvasCourseId: number;
}

const MODULE_SEEDS: ModuleSeed[] = [
  { id: MOD.cs2040s, code: "CS2040S", name: "Data Structures and Algorithms", color: "blue", emoji: "🌳", credits: 4, canvasCourseId: 1001 },
  { id: MOD.cs2103t, code: "CS2103T", name: "Software Engineering", color: "violet", emoji: "🛠️", credits: 4, canvasCourseId: 1002 },
  { id: MOD.ma1521, code: "MA1521", name: "Calculus for Computing", color: "red", emoji: "📐", credits: 4, canvasCourseId: 1003 },
  { id: MOD.gea1000, code: "GEA1000", name: "Quantitative Reasoning with Data", color: "green", emoji: "📊", credits: 4, canvasCourseId: 1004 },
  { id: MOD.is1108, code: "IS1108", name: "Digital Ethics and Data Privacy", color: "amber", emoji: "⚖️", credits: 4, canvasCourseId: 1005 },
];

interface SlotSeed {
  id: string;
  moduleId: string;
  lessonType: LessonType;
  classNo: string;
  day: Weekday;
  start: string;
  end: string;
  venue: string;
  weeks: number[];
  source: "manual" | "nusmods";
}

const SLOT_SEEDS: SlotSeed[] = [
  { id: SLOT.cs2040sLecture, moduleId: MOD.cs2040s, lessonType: "Lecture", classNo: "1", day: 1, start: "10:00", end: "12:00", venue: "LT19", weeks: weeks(1, 13), source: "nusmods" },
  { id: SLOT.cs2040sTutorial, moduleId: MOD.cs2040s, lessonType: "Tutorial", classNo: "T01", day: 3, start: "10:00", end: "11:00", venue: "COM1-0203", weeks: weeks(1, 13), source: "nusmods" },
  { id: "demo-slot-cs2040s-lab", moduleId: MOD.cs2040s, lessonType: "Lab", classNo: "L01", day: 4, start: "14:00", end: "16:00", venue: "COM1-B103", weeks: [1, 3, 5, 7, 9, 11, 13], source: "nusmods" },
  { id: SLOT.cs2103tLecture, moduleId: MOD.cs2103t, lessonType: "Lecture", classNo: "1", day: 2, start: "14:00", end: "16:00", venue: "LT15", weeks: weeks(1, 13), source: "nusmods" },
  { id: "demo-slot-cs2103t-tutorial", moduleId: MOD.cs2103t, lessonType: "Tutorial", classNo: "T02", day: 4, start: "10:00", end: "12:00", venue: "COM2-0108", weeks: weeks(1, 13), source: "nusmods" },
  { id: "demo-slot-ma1521-lecture", moduleId: MOD.ma1521, lessonType: "Lecture", classNo: "1", day: 1, start: "14:00", end: "16:00", venue: "LT27", weeks: weeks(1, 13), source: "nusmods" },
  { id: "demo-slot-ma1521-tutorial", moduleId: MOD.ma1521, lessonType: "Tutorial", classNo: "T05", day: 2, start: "10:00", end: "11:00", venue: "S16-0307", weeks: weeks(1, 13), source: "nusmods" },
  { id: "demo-slot-gea1000-lecture", moduleId: MOD.gea1000, lessonType: "Lecture", classNo: "1", day: 3, start: "14:00", end: "16:00", venue: "LT11", weeks: weeks(1, 13), source: "nusmods" },
  { id: "demo-slot-gea1000-tutorial", moduleId: MOD.gea1000, lessonType: "Tutorial", classNo: "T12", day: 5, start: "10:00", end: "11:00", venue: "COM1-0212", weeks: weeks(1, 13), source: "nusmods" },
  { id: "demo-slot-is1108-lecture", moduleId: MOD.is1108, lessonType: "Lecture", classNo: "1", day: 5, start: "14:00", end: "16:00", venue: "LT9", weeks: weeks(1, 13), source: "nusmods" },
  { id: "demo-slot-is1108-tutorial", moduleId: MOD.is1108, lessonType: "Tutorial", classNo: "T03", day: 3, start: "16:00", end: "17:00", venue: "COM3-0102", weeks: weeks(1, 13), source: "manual" },
];

interface TaskSeed {
  id: string;
  moduleId: string | null;
  title: string;
  notes: string;
  kind: TaskKind;
  status: TaskStatus;
  priority: Priority;
  due: ISODateTime | null;
  allDay: boolean;
  start?: ISODateTime | null;
  focusDate?: string | null;
  subtasks?: Subtask[];
  source: Task["source"];
  sourceRef?: string | null;
  completedAt?: ISODateTime | null;
}

function subtask(id: string, title: string, done: boolean): Subtask {
  return { id, title, done };
}

export function buildDemoData(now: Date = new Date()): BackendData {
  const today = startOfDay(now);
  const todayIso = toISODate(today);
  const day = (offset: number) => toISODate(addDays(today, offset));
  const dt = (offset: number, time = "23:59") => combineDateTime(day(offset), time);
  const stamp = dt(-30, "09:00");

  // Make "today" fall in teaching week 4 so there is history, current work and future deadlines.
  const weekOneMonday = addDays(startOfISOWeek(today), -21);
  const guess = guessNusSemester(today);
  const semester: Semester = {
    id: SEMESTER_ID,
    name: `${guess.name} (Demo)`,
    school: "NUS",
    startDate: toISODate(weekOneMonday),
    teachingWeeks: 13,
    recessAfterWeek: 6,
    hasReadingWeek: true,
    examWeeks: 2,
    acadYear: guess.acadYear,
    semesterNo: guess.semesterNo,
    createdAt: stamp,
  };

  const modules: Module[] = MODULE_SEEDS.map((seed) => ({
    id: seed.id,
    semesterId: SEMESTER_ID,
    code: seed.code,
    name: seed.name,
    color: seed.color,
    emoji: seed.emoji,
    credits: seed.credits,
    canvasCourseId: seed.canvasCourseId,
    archived: false,
    createdAt: stamp,
  }));

  const slots: ClassSlot[] = SLOT_SEEDS.map((seed) => ({
    id: seed.id,
    semesterId: SEMESTER_ID,
    moduleId: seed.moduleId,
    lessonType: seed.lessonType,
    classNo: seed.classNo,
    day: seed.day,
    start: seed.start,
    end: seed.end,
    venue: seed.venue,
    weeks: seed.weeks,
    source: seed.source,
    createdAt: stamp,
  }));

  const ruleCreatedAt = combineDateTime(todayIso, "00:00");
  const rules: AutomationRule[] = [
    {
      id: RULE.cs2040sLecture,
      semesterId: SEMESTER_ID,
      moduleId: MOD.cs2040s,
      enabled: true,
      titleTemplate: "{code} Lecture {week} recording",
      kind: "lecture",
      priority: 3,
      notes: "Watch the lecture recording before Tuesday's tutorial.",
      weeks: weeks(1, 13),
      days: [1],
      dueTime: "23:59",
      classSlotId: SLOT.cs2040sLecture,
      excludedKeys: [],
      createdAt: ruleCreatedAt,
      updatedAt: ruleCreatedAt,
    },
    {
      id: RULE.cs2040sTutorial,
      semesterId: SEMESTER_ID,
      moduleId: MOD.cs2040s,
      enabled: true,
      titleTemplate: "{code} Tutorial {week} prep",
      kind: "tutorial",
      priority: 2,
      notes: "Attempt the tutorial questions before class.",
      weeks: weeks(2, 13),
      days: [3],
      dueTime: "10:00",
      classSlotId: SLOT.cs2040sTutorial,
      excludedKeys: [],
      createdAt: ruleCreatedAt,
      updatedAt: ruleCreatedAt,
    },
    {
      id: RULE.cs2103tLecture,
      semesterId: SEMESTER_ID,
      moduleId: MOD.cs2103t,
      enabled: true,
      titleTemplate: "{code} Lecture {week} recording",
      kind: "lecture",
      priority: 3,
      notes: "Watch before the Thursday tutorial.",
      weeks: weeks(1, 13),
      days: [2],
      dueTime: "23:59",
      classSlotId: SLOT.cs2103tLecture,
      excludedKeys: [],
      createdAt: ruleCreatedAt,
      updatedAt: ruleCreatedAt,
    },
  ];

  const tasks: Task[] = [];

  const addTask = (seed: TaskSeed): Task => {
    const task: Task = {
      id: seed.id,
      semesterId: SEMESTER_ID,
      moduleId: seed.moduleId,
      title: seed.title,
      notes: seed.notes,
      kind: seed.kind,
      status: seed.status,
      priority: seed.priority,
      due: seed.due,
      allDay: seed.allDay,
      start: seed.start ?? null,
      focusDate: seed.focusDate ?? null,
      subtasks: seed.subtasks ?? [],
      source: seed.source,
      sourceRef: seed.sourceRef ?? null,
      createdAt: stamp,
      updatedAt: seed.completedAt ?? stamp,
      completedAt: seed.completedAt ?? null,
    };
    tasks.push(task);
    return task;
  };

  // ---- tasks generated by the seeded automation rules (earlier weeks, done) ----
  const addAutomationOccurrences = (
    rule: AutomationRule,
    module: Module,
    weeksToSeed: number[],
  ): void => {
    const [dow] = rule.days;
    for (const weekNo of weeksToSeed) {
      const date = dateForTeachingWeekday(semester, weekNo, dow);
      const ref = ruleSourceRef(rule.id, occurrenceKey(weekNo, dow));
      const due = combineDateTime(toISODate(date), rule.dueTime);
      addTask({
        id: idFromSourceRef(ref),
        moduleId: rule.moduleId,
        title: renderTitle(rule.titleTemplate, { module, week: weekNo, date, n: weekNo }),
        notes: rule.notes,
        kind: rule.kind,
        status: "done",
        priority: rule.priority,
        due,
        allDay: false,
        source: "automation",
        sourceRef: ref,
        completedAt: due,
      });
    }
  };

  const moduleById = new Map(modules.map((m) => [m.id, m]));
  addAutomationOccurrences(rules[0], moduleById.get(MOD.cs2040s)!, [1, 2, 3]);
  addAutomationOccurrences(rules[1], moduleById.get(MOD.cs2040s)!, [2, 3]);
  addAutomationOccurrences(rules[2], moduleById.get(MOD.cs2103t)!, [1, 2, 3]);

  // ---- overdue ----
  addTask({
    id: "demo-task-is1108-post",
    moduleId: MOD.is1108,
    title: "Discussion Post 1",
    notes: "Post a 300-word response on the Canvas forum and reply to one classmate.",
    kind: "todo",
    status: "todo",
    priority: 3,
    due: dt(-3),
    allDay: true,
    source: "manual",
  });
  addTask({
    id: "demo-task-cs2103t-ip",
    moduleId: MOD.cs2103t,
    title: "v1.3 Individual Project",
    notes: "Add task deadlines, find-free-time and snooze features. Submit the JAR on Canvas.",
    kind: "assignment",
    status: "todo",
    priority: 1,
    due: dt(-2),
    allDay: true,
    subtasks: [
      subtask("demo-st-ip-1", "Read v1.3 requirements", true),
      subtask("demo-st-ip-2", "Implement deadlines + find-free-time", false),
      subtask("demo-st-ip-3", "Submit JAR and PR link", false),
    ],
    source: "canvas",
    sourceRef: "canvas:assignment:5001",
  });
  addTask({
    id: "demo-task-ma1521-ps3",
    moduleId: MOD.ma1521,
    title: "Problem Set 3",
    notes: "Sections 4.1–4.4. Show all working, especially for the Taylor series questions.",
    kind: "assignment",
    status: "doing",
    priority: 2,
    due: dt(-1),
    allDay: true,
    subtasks: [
      subtask("demo-st-ps3-1", "Q1–Q3", true),
      subtask("demo-st-ps3-2", "Q4–Q6", false),
    ],
    source: "manual",
  });

  // ---- due today ----
  addTask({
    id: "demo-task-cs2040s-ps4",
    moduleId: MOD.cs2040s,
    title: "Problem Set 4",
    notes: "Stack/queue and hashing questions. Submit on Canvas before 23:59.",
    kind: "assignment",
    status: "todo",
    priority: 1,
    due: dt(0),
    allDay: true,
    focusDate: todayIso,
    subtasks: [
      subtask("demo-st-ps4-1", "Q1: Stack with two queues", true),
      subtask("demo-st-ps4-2", "Q2: Hash table collisions", false),
      subtask("demo-st-ps4-3", "Write up complexity analysis", false),
    ],
    source: "manual",
  });
  addTask({
    id: "demo-task-gea1000-lab2",
    moduleId: MOD.gea1000,
    title: "Lab 2: Data Cleaning",
    notes: "Finish the R worksheet and upload the knit HTML.",
    kind: "lab",
    status: "todo",
    priority: 2,
    due: dt(0, "17:00"),
    allDay: false,
    focusDate: todayIso,
    source: "canvas",
    sourceRef: "canvas:assignment:5004",
  });
  addTask({
    id: "demo-task-is1108-reading",
    moduleId: MOD.is1108,
    title: "Reading: Privacy by Design",
    notes: "Read the Cavoukian excerpt before Wednesday's tutorial.",
    kind: "reading",
    status: "todo",
    priority: 3,
    due: dt(0),
    allDay: true,
    source: "manual",
  });

  // ---- coming up ----
  addTask({
    id: "demo-task-cs2040s-lab4",
    moduleId: MOD.cs2040s,
    title: "Lab 4: Balancing BSTs",
    notes: "Implement AVL rotations and pass the autograder tests.",
    kind: "lab",
    status: "todo",
    priority: 2,
    due: dt(1),
    allDay: true,
    source: "manual",
  });
  addTask({
    id: "demo-task-cs2040s-quiz",
    moduleId: MOD.cs2040s,
    title: "Midterm Quiz",
    notes: "In COM1-0203. Closed book, 60 minutes. Covers weeks 1–4.",
    kind: "quiz",
    status: "todo",
    priority: 1,
    due: dt(2, "10:00"),
    allDay: false,
    source: "manual",
  });
  addTask({
    id: "demo-task-ma1521-tut4",
    moduleId: MOD.ma1521,
    title: "Tutorial 4 Worksheet",
    notes: "Attempt all questions before the Tuesday tutorial.",
    kind: "assignment",
    status: "todo",
    priority: 2,
    due: dt(2),
    allDay: true,
    source: "manual",
  });
  addTask({
    id: "demo-task-is1108-reflection",
    moduleId: MOD.is1108,
    title: "Reading Reflection 1",
    notes: "500 words on the tension between convenience and consent.",
    kind: "todo",
    status: "todo",
    priority: 3,
    due: dt(4),
    allDay: true,
    source: "manual",
  });
  addTask({
    id: "demo-task-gea1000-proposal",
    moduleId: MOD.gea1000,
    title: "Group Project Proposal",
    notes: "Submit the research question, dataset choice and division of work.",
    kind: "assignment",
    status: "todo",
    priority: 2,
    due: dt(5),
    allDay: true,
    subtasks: [
      subtask("demo-st-proj-1", "Agree on research question", true),
      subtask("demo-st-proj-2", "Find a suitable dataset", false),
      subtask("demo-st-proj-3", "Draft the proposal", false),
    ],
    source: "canvas",
    sourceRef: "canvas:assignment:5005",
  });
  addTask({
    id: "demo-task-cs2103t-v14",
    moduleId: MOD.cs2103t,
    title: "v1.4 SetUp",
    notes: "Set up the greenfield project skeleton and CI workflow.",
    kind: "assignment",
    status: "todo",
    priority: 2,
    due: dt(6),
    allDay: true,
    source: "manual",
  });
  addTask({
    id: "demo-task-ma1521-quiz2",
    moduleId: MOD.ma1521,
    title: "Quiz 2",
    notes: "25-minute in-class quiz on integration techniques.",
    kind: "quiz",
    status: "todo",
    priority: 2,
    due: dt(7, "10:00"),
    allDay: false,
    source: "manual",
  });

  // ---- later in the semester ----
  addTask({
    id: "demo-task-gea1000-quiz2",
    moduleId: MOD.gea1000,
    title: "Quiz 2",
    notes: "Covers probability and study design. Two attempts allowed.",
    kind: "quiz",
    status: "todo",
    priority: 2,
    due: dt(9, "17:00"),
    allDay: false,
    source: "canvas",
    sourceRef: "canvas:assignment:5006",
  });
  addTask({
    id: "demo-task-cs2040s-midterm",
    moduleId: MOD.cs2040s,
    title: "Midterm Test",
    notes: "Evening paper in MPSH1. Covers weeks 1–6. Two A4 cheat sheets allowed.",
    kind: "exam",
    status: "todo",
    priority: 1,
    due: dt(10, "20:00"),
    start: dt(10, "18:00"),
    allDay: false,
    source: "manual",
  });
  addTask({
    id: "demo-task-is1108-presentation",
    moduleId: MOD.is1108,
    title: "Group Presentation",
    notes: "Present the case study and submit slides the night before.",
    kind: "assignment",
    status: "todo",
    priority: 3,
    due: dt(11),
    allDay: true,
    source: "manual",
  });
  addTask({
    id: "demo-task-ma1521-midterm",
    moduleId: MOD.ma1521,
    title: "Midterm Test",
    notes: "Morning paper in LT27. Covers all material up to week 6.",
    kind: "exam",
    status: "todo",
    priority: 1,
    due: dt(12, "12:00"),
    start: dt(12, "09:00"),
    allDay: false,
    source: "manual",
  });

  // ---- completed work ----
  addTask({
    id: "demo-task-cs2040s-ps3",
    moduleId: MOD.cs2040s,
    title: "Problem Set 3",
    notes: "Linked list and recursion problems.",
    kind: "assignment",
    status: "done",
    priority: 1,
    due: dt(-7),
    allDay: true,
    completedAt: dt(-8, "18:00"),
    source: "manual",
  });
  addTask({
    id: "demo-task-gea1000-lab1",
    moduleId: MOD.gea1000,
    title: "Lab 1: Introduction",
    notes: "R setup and basic summary statistics.",
    kind: "lab",
    status: "done",
    priority: 2,
    due: dt(-7),
    allDay: true,
    completedAt: dt(-7, "16:00"),
    source: "manual",
  });
  addTask({
    id: "demo-task-ma1521-ps2",
    moduleId: MOD.ma1521,
    title: "Problem Set 2",
    notes: "Limits and continuity.",
    kind: "assignment",
    status: "done",
    priority: 2,
    due: dt(-8),
    allDay: true,
    completedAt: dt(-9, "21:00"),
    source: "manual",
  });
  addTask({
    id: "demo-task-cs2103t-v12",
    moduleId: MOD.cs2103t,
    title: "v1.2 Solo Project",
    notes: "Submit the working CLI todo app.",
    kind: "assignment",
    status: "done",
    priority: 2,
    due: dt(-9),
    allDay: true,
    completedAt: dt(-10, "22:00"),
    source: "manual",
  });

  const pendingSeed = (
    ref: string,
    courseId: number,
    moduleId: string,
    title: string,
    kind: TaskKind,
    due: ISODateTime | null,
    extra: Partial<CanvasPendingItem> = {},
  ): CanvasPendingItem => ({
    id: idFromSourceRef(ref),
    ref,
    courseId,
    semesterId: SEMESTER_ID,
    moduleId,
    title,
    notes: "",
    kind,
    priority: 3,
    due,
    allDay: false,
    submitted: false,
    createdAt: stamp,
    updatedAt: stamp,
    ...extra,
  });

  const canvasPending: CanvasPendingItem[] = [
    pendingSeed("canvas:assignment:5101", 1003, MOD.ma1521, "PS3 submission", "assignment", dt(-1)),
    pendingSeed("canvas:assignment:5102", 1002, MOD.cs2103t, "Iteration v1.4 deliverables", "assignment", dt(9), {
      notes: "Submit the v1.4 JAR and project documents on Canvas.",
    }),
    pendingSeed("canvas:assignment:5103", 1001, MOD.cs2040s, "Quiz 2: Hashing", "quiz", dt(6, "18:00")),
    pendingSeed("canvas:assignment:5104", 1004, MOD.gea1000, "Data Story Proposal", "assignment", null),
    pendingSeed("canvas:event:9001", 1005, MOD.is1108, "Guest Lecture: AI Governance", "event", dt(4, "18:00"), {
      start: dt(4, "16:00"),
    }),
    pendingSeed("canvas:assignment:5105", 1004, MOD.gea1000, "Reflection 1", "assignment", dt(-6), {
      submitted: true,
    }),
  ];

  const notes: Note[] = [
    {
      id: padId(MOD.cs2040s),
      semesterId: SEMESTER_ID,
      moduleId: MOD.cs2040s,
      kind: "pad",
      title: "",
      body: [
        "## CS2040S Notepad",
        "",
        "**Assessment**",
        "- Problem sets: 20%",
        "- Midterm test: 20%",
        "- Final exam: 50%",
        "- Tutorial participation: 10%",
        "",
        "**Contact**",
        "- Lecturer: Prof. Tan, office hours Tue 14:00–16:00",
        "- TA: Wei Ming, consultation Thu 10:00 in COM1-0203",
        "",
        "**Before the midterm**",
        "- [ ] Finish week 1–4 lecture recordings",
        "- [ ] Attempt problem set 4",
        "- [ ] Print two A4 cheat sheets",
      ].join("\n"),
      week: null,
      taskIds: [],
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: "demo-note-cs2040s-midterm",
      semesterId: SEMESTER_ID,
      moduleId: MOD.cs2040s,
      kind: "note",
      title: "Midterm cheat sheet",
      body: [
        "## Topics to revise",
        "- **AVL trees**: rotation cases and balance factor",
        "- **Hashing**: separate chaining vs open addressing",
        "- **Heaps**: sift-up, sift-down, build-heap in O(n)",
        "",
        "## Reminders",
        "- Two A4 sheets allowed, both sides",
        "- Evening paper in MPSH1, bring student card",
      ].join("\n"),
      week: 6,
      taskIds: ["demo-task-cs2040s-midterm"],
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: "demo-note-cs2040s-ps4",
      semesterId: SEMESTER_ID,
      moduleId: MOD.cs2040s,
      kind: "note",
      title: "Problem Set 4 hints",
      body: [
        "### Q1: Stack with two queues",
        "- Push is O(1); move elements on pop when the out stack is empty.",
        "",
        "### Q2: Hash table collisions",
        "- Compare linear probing with quadratic probing on a full table.",
      ].join("\n"),
      week: 4,
      taskIds: ["demo-task-cs2040s-ps4"],
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: "demo-note-cs2103t-ip",
      semesterId: SEMESTER_ID,
      moduleId: MOD.cs2103t,
      kind: "note",
      title: "v1.3 submission checklist",
      body: [
        "## Due on Canvas",
        "- [x] Add task deadlines",
        "- [ ] Add find-free-time",
        "- [ ] Add snooze",
        "- [ ] Tag the release and upload the JAR",
      ].join("\n"),
      week: 4,
      taskIds: ["demo-task-cs2103t-ip"],
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];

  const settings = mergeSettings({
    activeSemesterId: SEMESTER_ID,
    showWeekends: true,
    reminders: defaultReminderByKind(),
    canvas: {
      baseUrl: "https://canvas.nus.edu.sg",
      token: null,
      lastSyncAt: dt(-1, "18:00"),
      courseMap: {
        "1001": MOD.cs2040s,
        "1002": MOD.cs2103t,
        "1003": MOD.ma1521,
        "1004": MOD.gea1000,
        "1005": MOD.is1108,
      },
      includeEvents: true,
    },
    onboarded: true,
  });

  return {
    semesters: [semester],
    modules,
    tasks,
    rules,
    slots,
    canvasPending,
    notes,
    settings,
  };
}
