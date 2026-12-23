import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/client", () => ({
  aiPost: vi.fn(),
  isAbortError: (error: unknown) =>
    typeof error === "object" &&
    error !== null &&
    (error as { name?: string }).name === "AbortError",
}));

vi.mock("@/lib/ai/noteImage", () => ({
  photoToJpeg: vi.fn(),
}));

vi.mock("@/lib/ai/pdf", () => ({
  loadPdf: vi.fn(),
}));

vi.mock("./useCreateNote", () => ({
  useCreateNote: () => ({ createNote: vi.fn() }),
}));

import { AI_LIMITS } from "@/lib/ai/contract";
import {
  canCreateScanNote,
  fitPageLimit,
  joinScanMarkdown,
  orderScanPages,
} from "./useNoteScan";
import type { NoteScanPage } from "./useNoteScan";

type PageLike = Pick<NoteScanPage, "pageNumber" | "status" | "markdown">;

describe("orderScanPages", () => {
  it("puts pages in the order they were added", () => {
    const pages = [
      { id: "c", pageNumber: 3 },
      { id: "a", pageNumber: 1 },
      { id: "b", pageNumber: 2 },
    ];
    expect(orderScanPages(pages).map((page) => page.id)).toEqual(["a", "b", "c"]);
    expect(pages.map((page) => page.id)).toEqual(["c", "a", "b"]);
  });
});

describe("fitPageLimit", () => {
  it("allows pages up to the per-scan limit", () => {
    expect(fitPageLimit(0, 3)).toEqual({ allowed: 3, skipped: 0 });
    expect(fitPageLimit(0, AI_LIMITS.maxImagePages)).toEqual({
      allowed: AI_LIMITS.maxImagePages,
      skipped: 0,
    });
  });

  it("skips pages beyond the limit and counts them", () => {
    expect(fitPageLimit(AI_LIMITS.maxImagePages - 1, 3)).toEqual({
      allowed: 1,
      skipped: 2,
    });
    expect(fitPageLimit(AI_LIMITS.maxImagePages, 2)).toEqual({ allowed: 0, skipped: 2 });
    expect(fitPageLimit(0, AI_LIMITS.maxImagePages + 4)).toEqual({
      allowed: AI_LIMITS.maxImagePages,
      skipped: 4,
    });
  });

  it("respects a custom maximum", () => {
    expect(fitPageLimit(1, 5, 4)).toEqual({ allowed: 3, skipped: 2 });
  });
});

describe("joinScanMarkdown", () => {
  it("joins read pages in order with a blank line, leaving out failures and empty pages", () => {
    const pages: PageLike[] = [
      { pageNumber: 3, status: "done", markdown: "Third" },
      { pageNumber: 1, status: "done", markdown: "First\n" },
      { pageNumber: 2, status: "failed", markdown: null },
      { pageNumber: 4, status: "done", markdown: "   " },
      { pageNumber: 5, status: "reading", markdown: null },
    ];
    expect(joinScanMarkdown(pages)).toBe("First\n\nThird");
  });

  it("returns an empty string when nothing was read", () => {
    const pages: PageLike[] = [
      { pageNumber: 1, status: "failed", markdown: null },
      { pageNumber: 2, status: "reading", markdown: null },
    ];
    expect(joinScanMarkdown(pages)).toBe("");
  });
});

describe("canCreateScanNote", () => {
  it("requires at least one read page and no page still reading", () => {
    expect(
      canCreateScanNote([
        { status: "done", markdown: "Read" },
        { status: "failed", markdown: null },
      ]),
    ).toBe(true);
    expect(
      canCreateScanNote([
        { status: "done", markdown: "Read" },
        { status: "reading", markdown: null },
      ]),
    ).toBe(false);
    expect(canCreateScanNote([{ status: "failed", markdown: null }])).toBe(false);
    expect(canCreateScanNote([{ status: "done", markdown: "  " }])).toBe(false);
    expect(canCreateScanNote([])).toBe(false);
  });
});
