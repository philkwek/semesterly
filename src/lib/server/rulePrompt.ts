// Prompt builder for the plain-English automation rule feature: turns app
// context into compact chat messages for the SoCLaaS text model. Pure, no I/O.

import type { ChatMessage, RuleAiRequest, RuleClassSlotContext } from "@/lib/ai/contract";
import { TASK_KINDS } from "@/lib/types";
import { describeSemester } from "./aiPrompts";

const KIND_LIST = TASK_KINDS.join(", ");
const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function compactWeekRanges(weeks: number[]): string {
  const sorted = Array.from(new Set(weeks.filter((w) => Number.isInteger(w)))).sort(
    (a, b) => a - b,
  );
  if (sorted.length === 0) return "no weeks";
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const week = sorted[i];
    if (week === prev + 1) {
      prev = week;
      continue;
    }
    ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = week;
    prev = week;
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  const label = ranges.join(", ");
  return ranges.length === 1 && !label.includes("-") ? `week ${label}` : `weeks ${label}`;
}

function classLine(slot: RuleClassSlotContext): string {
  const day = WEEKDAY_SHORT[slot.day - 1] ?? String(slot.day);
  return `${slot.moduleCode} ${slot.lessonType} ${day} ${slot.start}-${slot.end} ${compactWeekRanges(slot.weeks)}`;
}

/** System + user messages for turning a plain-English rule into JSON. */
export function ruleMessages(req: RuleAiRequest): ChatMessage[] {
  const modules =
    req.modules.length > 0
      ? req.modules.map((m) => (m.name ? `- ${m.code}: ${m.name}` : `- ${m.code}`)).join("\n")
      : "(none)";
  const classes =
    req.classSlots.length > 0
      ? req.classSlots.map((slot) => `- ${classLine(slot)}`).join("\n")
      : "(none)";
  const system = [
    'You turn a student\'s plain-English description of a weekly recurring reminder into a single JSON object: {"moduleCode":string|null,"titleTemplate":string,"kind":string,"priority":number,"notes":string,"weeks":number[]|null,"dueTime":string|null,"schedule":RuleSchedule}.',
    "titleTemplate: task title with tokens {module} {code} {week} {date} {n}; use {week} for the teaching week number. Keep it short.",
    "moduleCode: one of the listed module codes, or null.",
    `kind: one of ${KIND_LIST}.`,
    "priority: 1 highest .. 4 lowest; default 3.",
    'notes: optional extra plain-text notes; "" when none.',
    "weeks: teaching week numbers the reminder runs, or null for the default (the class's weeks for relativeToClass, else every teaching week).",
    'dueTime: local 24h "HH:mm" the task is due, or null for the default (class start for relativeToClass offsetDays 0, else 23:59).',
    'schedule: either {"type":"days","days":[1..7]} for fixed weekdays, or {"type":"relativeToClass","lessonType":"Tutorial"|"Lecture"|"Laboratory"|"Recitation"|"Sectional Teaching"|"Seminar-Style Module Class"|"Workshop"|"Other","offsetDays":-6..6} to anchor to the module\'s classes of that lesson type (offsetDays -1 = day before each class, 0 = class day, +1 = day after). Prefer relativeToClass whenever the user anchors to a class ("before each tutorial", "after every lecture", "on lab days").',
    "day 1=Mon..7=Sun. NEVER compute calendar dates or weekdays from the timetable yourself — the app resolves them.",
    `Modules:\n${modules}`,
    `Classes:\n${classes}`,
    `Semester:\n${describeSemester(req.semester)}`,
    [
      "Examples:",
      '"prep for CS2040S tutorials the night before" -> {"moduleCode":"CS2040S","titleTemplate":"{code} Tutorial {week} prep","kind":"tutorial","priority":3,"notes":"","weeks":null,"dueTime":null,"schedule":{"type":"relativeToClass","lessonType":"Tutorial","offsetDays":-1}}',
      '"every sunday 8pm review MA1521 weeks 1-6" -> {"moduleCode":"MA1521","titleTemplate":"{code} Review {week}","kind":"reading","priority":3,"notes":"","weeks":[1,2,3,4,5,6],"dueTime":"20:00","schedule":{"type":"days","days":[7]}}',
      '"assign CS2040S problem sets every friday 2359" -> {"moduleCode":"CS2040S","titleTemplate":"{code} Problem Set {week}","kind":"assignment","priority":3,"notes":"","weeks":null,"dueTime":"23:59","schedule":{"type":"days","days":[5]}}',
      '"submit each CS2040S lab on lab day" -> {"moduleCode":"CS2040S","titleTemplate":"{code} Lab {week}","kind":"lab","priority":3,"notes":"","weeks":null,"dueTime":null,"schedule":{"type":"relativeToClass","lessonType":"Laboratory","offsetDays":0}}',
    ].join("\n"),
    "Reply with JSON only.",
  ].join("\n\n");
  return [
    { role: "system", content: system },
    { role: "user", content: req.text },
  ];
}
