import { describe, expect, it } from "vitest";
import type { AiSemesterContext, ChatMessage, RuleAiRequest } from "@/lib/ai/contract";
import { ruleMessages } from "./rulePrompt";

const SEM: AiSemesterContext = {
  name: "AY26/27 Sem 2",
  school: "NUS",
  startDate: "2027-01-11",
  teachingWeeks: 13,
  recessAfterWeek: 6,
  hasReadingWeek: true,
  examWeeks: 2,
};

const REQ: RuleAiRequest = {
  text: "prep for CS2040S tutorials the night before",
  modules: [
    { code: "CS2040S", name: "Data Structures and Algorithms" },
    { code: "MA1521", name: "Calculus for Computing" },
  ],
  classSlots: [
    {
      moduleCode: "CS2040S",
      lessonType: "Tutorial",
      day: 2,
      start: "10:00",
      end: "11:00",
      weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    },
    {
      moduleCode: "CS2040S",
      lessonType: "Lecture",
      day: 1,
      start: "14:00",
      end: "16:00",
      weeks: [1, 2, 3, 4, 5, 6, 8, 9, 10],
    },
    {
      moduleCode: "MA1521",
      lessonType: "Laboratory",
      day: 5,
      start: "09:00",
      end: "10:00",
      weeks: [4],
    },
  ],
  semester: SEM,
};

function systemContent(messages: ChatMessage[]): string {
  const first = messages[0];
  expect(first.role).toBe("system");
  expect(typeof first.content).toBe("string");
  return first.content as string;
}

describe("ruleMessages", () => {
  it("includes compact class lines with weekdays and week ranges", () => {
    const system = systemContent(ruleMessages(REQ));
    expect(system).toContain("CS2040S Tutorial Tue 10:00-11:00 weeks 3-13");
    expect(system).toContain("CS2040S Lecture Mon 14:00-16:00 weeks 1-6, 8-10");
    expect(system).toContain("MA1521 Laboratory Fri 09:00-10:00 week 4");
  });

  it("includes module codes and names, semester facts and the output shape", () => {
    const system = systemContent(ruleMessages(REQ));
    expect(system).toContain("CS2040S");
    expect(system).toContain("Data Structures and Algorithms");
    expect(system).toContain("MA1521");
    expect(system).toContain("Calculus for Computing");
    expect(system).toContain("AY26/27 Sem 2");
    expect(system).toContain("Monday 2027-01-11");
    expect(system).toContain("13 teaching weeks");
    expect(system).toContain("recess week after week 6");
    expect(system).toContain("reading week: yes");
    expect(system).toContain("2 exam weeks");
    expect(system).toContain('"titleTemplate"');
    expect(system).toContain('"moduleCode"');
    expect(system).toContain('"weeks"');
    expect(system).toContain('"dueTime"');
    expect(system).toContain('"schedule"');
  });

  it("explains title tokens, kinds, priority, weeks, dueTime and schedule variants", () => {
    const system = systemContent(ruleMessages(REQ));
    for (const token of ["{module}", "{code}", "{week}", "{date}", "{n}"]) {
      expect(system).toContain(token);
    }
    expect(system).toContain("teaching week number");
    expect(system).toContain("assignment");
    expect(system).toContain("todo");
    expect(system).toContain("1 highest .. 4 lowest");
    expect(system).toContain("default 3");
    expect(system).toContain("teaching week numbers");
    expect(system).toContain('"HH:mm"');
    expect(system).toContain('"type":"days"');
    expect(system).toContain('"type":"relativeToClass"');
    expect(system).toContain("offsetDays -1 = day before each class");
    expect(system).toContain("day 1=Mon..7=Sun");
    expect(system).toContain("NEVER compute calendar dates");
    expect(system).toContain("Prefer relativeToClass");
    expect(system).toContain("JSON only");
  });

  it("includes short examples for class-relative and weekday rules", () => {
    const system = systemContent(ruleMessages(REQ));
    expect(system).toContain("prep for CS2040S tutorials the night before");
    expect(system).toContain('"lessonType":"Tutorial","offsetDays":-1');
    expect(system).toContain("every sunday 8pm review MA1521 weeks 1-6");
    expect(system).toContain('"days":[7]');
    expect(system).toContain('"dueTime":"20:00"');
    expect(system).toContain('"weeks":[1,2,3,4,5,6]');
  });

  it("puts the user text in the last message", () => {
    const messages = ruleMessages(REQ);
    expect(messages).toHaveLength(2);
    const last = messages[messages.length - 1];
    expect(last.role).toBe("user");
    expect(last.content).toBe(REQ.text);
  });

  it("shows (none) when there are no modules or classes", () => {
    const system = systemContent(
      ruleMessages({ ...REQ, modules: [], classSlots: [] }),
    );
    expect(system).toContain("Modules:\n(none)");
    expect(system).toContain("Classes:\n(none)");
  });

  it("lists modules without names compactly", () => {
    const system = systemContent(
      ruleMessages({ ...REQ, modules: [{ code: "CS2040S", name: "" }] }),
    );
    expect(system).toContain("- CS2040S");
  });
});
