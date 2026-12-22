import { describe, expect, it } from "vitest";
import { changedTaskFields, taskPayload, type TaskFormValues } from "./taskPayload";

const form: TaskFormValues = {
  title: "Essay",
  moduleId: null,
  kind: "todo",
  priority: 3,
  status: "todo",
  dueDate: "2027-01-11",
  dueTime: "12:00",
  notes: "",
  subtasks: [{ id: "s1", title: "Draft", done: false }],
  focusToday: false,
  reminder: { mode: "default", items: [] },
};
const changes = (patch: Partial<TaskFormValues>) =>
  changedTaskFields(
    taskPayload(form, "2027-01-04"),
    taskPayload({ ...form, ...patch }, "2027-01-04"),
  );

describe("changedTaskFields", () => {
  it("is empty when nothing changed, comparing subtasks and reminder by value", () => {
    expect(changes({})).toEqual({});
    expect(
      changes({ subtasks: [{ ...form.subtasks[0] }], reminder: { mode: "default", items: [] } }),
    ).toEqual({});
  });

  it("sends only what changed", () => {
    expect(changes({ notes: "hi" })).toEqual({ notes: "hi" });
  });

  it("sends due and allDay together", () => {
    expect(Object.keys(changes({ dueTime: "" })).sort()).toEqual(["allDay", "due"]);
    expect(Object.keys(changes({ dueTime: "13:00" })).sort()).toEqual(["allDay", "due"]);
  });
});
