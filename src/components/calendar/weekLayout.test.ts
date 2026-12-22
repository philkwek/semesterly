import { describe, expect, it } from "vitest";
import { assignLanes, type CalendarItem } from "@/lib/calendarItems";
import { blockInterval, clusterMarkers } from "./weekLayout";

function item(id: string, start: string, end: string | null = null): CalendarItem {
  return {
    id,
    kind: "task",
    title: id,
    start: new Date(`2027-01-11T${start}`),
    end: end ? new Date(`2027-01-11T${end}`) : null,
    allDay: false,
    moduleId: null,
    done: false,
  };
}

const ids = (clusters: CalendarItem[][]) => clusters.map((c) => c.map((i) => i.id));

describe("week layout", () => {
  it("groups markers that would be drawn over each other, also at the bottom", () => {
    expect(
      ids(clusterMarkers([item("a", "10:00"), item("b", "10:00"), item("c", "11:00")])),
    ).toEqual([["a", "b"], ["c"]]);
    expect(ids(clusterMarkers([item("d", "22:30"), item("e", "23:59")]))).toEqual([["d", "e"]]);
  });

  it("gives a block with no length its own lane beside a class at the same time", () => {
    const lanes = assignLanes(
      [item("class", "10:00", "11:00"), item("event", "10:00", "10:00")].map(blockInterval),
    );
    expect(lanes.map((l) => l.lane)).toEqual([0, 1]);
  });

  it("keeps back-to-back blocks in one lane", () => {
    const lanes = assignLanes(
      [item("a", "09:00", "09:50"), item("b", "09:50", "10:40")].map(blockInterval),
    );
    expect(lanes.map((l) => l.lanes)).toEqual([1, 1]);
  });
});
