import { describe, expect, it, vi } from "vitest";
import {
  AI_LIMITS,
  type SummaryAiRequest,
  type SummaryAiResponse,
} from "@/lib/ai/contract";
import { buildSummaryBatches, runSummaries } from "@/lib/ai/canvasSummaries";
import { descriptionKey } from "@/lib/canvasPending";
import type { CanvasPendingItem } from "@/lib/types";

function makePending(overrides: Partial<CanvasPendingItem> = {}): CanvasPendingItem {
  return {
    id: "canvas_assignment_1",
    ref: "canvas:assignment:1",
    courseId: 101,
    semesterId: "sem-1",
    moduleId: "mod-cs2040s",
    title: "Problem Set 1",
    notes: "Solve all questions.",
    kind: "assignment",
    priority: 3,
    due: "2027-01-20T15:59:00.000Z",
    allDay: false,
    submitted: false,
    createdAt: "2027-01-14T00:00:00.000Z",
    updatedAt: "2027-01-14T00:00:00.000Z",
    ...overrides,
  };
}

describe("buildSummaryBatches", () => {
  it("skips items with an empty or whitespace description", () => {
    const pending = [
      makePending({ id: "empty", ref: "canvas:assignment:empty", notes: "" }),
      makePending({ id: "blank", ref: "canvas:assignment:blank", notes: " \n\t " }),
    ];
    expect(buildSummaryBatches(pending)).toEqual([]);
  });

  it("skips items that already have a current summary, including empty text", () => {
    const withText = makePending({ id: "a", ref: "canvas:assignment:a" });
    const withEmpty = makePending({ id: "b", ref: "canvas:assignment:b" });
    const pending = [
      { ...withText, summary: { key: descriptionKey(withText), text: "- Point" } },
      { ...withEmpty, summary: { key: descriptionKey(withEmpty), text: "" } },
    ];
    expect(buildSummaryBatches(pending)).toEqual([]);
  });

  it("includes an item whose summary is for an older description", () => {
    const old = makePending({ notes: "An older description." });
    const item = makePending({
      id: "stale",
      ref: "canvas:assignment:stale",
      summary: { key: descriptionKey(old), text: "- Old point" },
    });
    const batches = buildSummaryBatches([item]);
    expect(batches).toHaveLength(1);
    expect(batches[0].request.items).toEqual([
      { id: item.id, title: item.title, description: item.notes },
    ]);
    expect(batches[0].keys.get(item.id)).toBe(descriptionKey(item));
  });

  it("groups items into batches of summaryMaxItems", () => {
    const count = AI_LIMITS.summaryMaxItems * 2 + 1;
    const pending = Array.from({ length: count }, (_, i) =>
      makePending({ id: `item-${i}`, ref: `canvas:assignment:${i}`, title: `Item ${i}` }),
    );
    const batches = buildSummaryBatches(pending);
    expect(batches.map((batch) => batch.request.items.length)).toEqual([
      AI_LIMITS.summaryMaxItems,
      AI_LIMITS.summaryMaxItems,
      1,
    ]);
    const sentIds = batches.flatMap((batch) => batch.request.items.map((item) => item.id));
    expect(sentIds).toEqual(pending.map((item) => item.id));
    for (const batch of batches) {
      for (const item of pending) {
        if (batch.keys.has(item.id)) {
          expect(batch.keys.get(item.id)).toBe(descriptionKey(item));
        }
      }
    }
  });

  it("sends a long description whole and keeps each batch under summaryBatchChars", () => {
    const half = AI_LIMITS.summaryBatchChars / 2;
    const lengths = [half, half, 10, AI_LIMITS.summaryBatchChars * 2, 10];
    const pending = lengths.map((length, i) =>
      makePending({ id: `item-${i}`, ref: `canvas:assignment:${i}`, notes: "x".repeat(length) }),
    );
    const sent = buildSummaryBatches(pending).map((batch) =>
      batch.request.items.map((item) => item.description.length),
    );
    expect(sent).toEqual([[half, half], [10], [AI_LIMITS.summaryBatchChars * 2], [10]]);
  });

  it("cuts each description to summaryMaxChars but keys the full description", () => {
    const long = "x".repeat(AI_LIMITS.summaryMaxChars + 50);
    const item = makePending({ id: "long", ref: "canvas:assignment:long", notes: long });
    const batches = buildSummaryBatches([item]);
    expect(batches[0].request.items[0].description).toBe(long.slice(0, AI_LIMITS.summaryMaxChars));
    expect(batches[0].request.items[0].description).toHaveLength(AI_LIMITS.summaryMaxChars);
    expect(batches[0].keys.get(item.id)).toBe(descriptionKey(item));
  });

  it("sends only id, title and description", () => {
    const item = makePending();
    const batches = buildSummaryBatches([item]);
    const sent = batches[0].request.items[0] as unknown as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(["description", "id", "title"]);
    expect(sent).toEqual({ id: item.id, title: item.title, description: item.notes });
  });
});

describe("runSummaries", () => {
  it("formats points as a hyphenated list", async () => {
    const item = makePending();
    const batches = buildSummaryBatches([item]);
    const onResult = vi.fn();
    await runSummaries(batches, {
      post: async () => ({ summaries: [{ itemId: item.id, points: ["a", "b"] }] }),
      onResult,
    });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith([
      { id: item.id, key: descriptionKey(item), text: "- a\n- b" },
    ]);
  });

  it("gives an empty text when there are no points", async () => {
    const item = makePending();
    const batches = buildSummaryBatches([item]);
    const onResult = vi.fn();
    await runSummaries(batches, {
      post: async () => ({ summaries: [{ itemId: item.id, points: [] }] }),
      onResult,
    });
    expect(onResult).toHaveBeenCalledWith([{ id: item.id, key: descriptionKey(item), text: "" }]);
  });

  it("reports nothing for items missing from the reply or unknown ids", async () => {
    const first = makePending({ id: "first", ref: "canvas:assignment:first" });
    const second = makePending({ id: "second", ref: "canvas:assignment:second" });
    const batches = buildSummaryBatches([first, second]);
    const onResult = vi.fn();
    await runSummaries(batches, {
      post: async () => ({
        summaries: [
          { itemId: "ghost", points: ["Unknown"] },
          { itemId: "first", points: ["Known"] },
        ],
      }),
      onResult,
    });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith([
      { id: "first", key: descriptionKey(first), text: "- Known" },
    ]);

    const noMatches = vi.fn();
    await runSummaries(batches, {
      post: async () => ({ summaries: [{ itemId: "ghost", points: ["Unknown"] }] }),
      onResult: noMatches,
    });
    expect(noMatches).not.toHaveBeenCalled();
  });

  it("continues after a failed batch", async () => {
    const bad = Array.from({ length: AI_LIMITS.summaryMaxItems }, (_, i) =>
      makePending({ id: `bad-${i}`, ref: `canvas:assignment:bad-${i}` }),
    );
    const good = makePending({ id: "good", ref: "canvas:assignment:good" });
    const batches = buildSummaryBatches([...bad, good]);
    expect(batches).toHaveLength(2);
    const onResult = vi.fn();
    await runSummaries(batches, {
      post: async (req) => {
        if (req.items.some((item) => item.id.startsWith("bad-"))) {
          throw new Error("batch failed");
        }
        return { summaries: req.items.map((item) => ({ itemId: item.id, points: ["ok"] })) };
      },
      onResult,
    });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith([
      { id: good.id, key: descriptionKey(good), text: "- ok" },
    ]);
  });

  it("runs at most three batches at once", async () => {
    const items = Array.from({ length: AI_LIMITS.summaryMaxItems * 7 }, (_, i) =>
      makePending({ id: `item-${i}`, ref: `canvas:assignment:${i}` }),
    );
    const batches = buildSummaryBatches(items);
    expect(batches).toHaveLength(7);

    let active = 0;
    let peak = 0;
    const releases: Array<() => void> = [];
    const post = (req: SummaryAiRequest): Promise<SummaryAiResponse> => {
      active++;
      peak = Math.max(peak, active);
      return new Promise((resolve) => {
        releases.push(() => {
          active--;
          resolve({ summaries: req.items.map((item) => ({ itemId: item.id, points: [] })) });
        });
      });
    };
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    const run = runSummaries(batches, { post, onResult: () => {} });
    await flush();
    expect(active).toBe(3);
    expect(peak).toBe(3);

    while (releases.length > 0) {
      const release = releases.shift();
      release?.();
      await flush();
    }
    await run;
    expect(peak).toBe(3);
  });
});
