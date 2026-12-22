import { beforeEach, describe, expect, it, vi } from "vitest";

const getDocumentMock = vi.fn();

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: getDocumentMock,
}));

import { loadPdf } from "./pdf";

describe("loadPdf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("inserts spaces between adjacent text items without hasEOL and calls page.cleanup()", async () => {
    const cleanup = vi.fn();
    const destroy = vi.fn().mockResolvedValue(undefined);
    const page = {
      getTextContent: vi.fn().mockResolvedValue({
        items: [
          { str: "Assignment 1", hasEOL: false },
          { str: "10%", hasEOL: false },
          { str: "Week 4", hasEOL: true },
          { str: "Final Exam", hasEOL: false },
        ],
      }),
      cleanup,
    };
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: vi.fn().mockResolvedValue(page),
      }),
      destroy,
    });

    const loaded = await loadPdf(new ArrayBuffer(8));
    expect(loaded.numPages).toBe(1);
    expect(loaded.pages[0]?.text).toBe("Assignment 1 10% Week 4\nFinal Exam");
    expect(cleanup).toHaveBeenCalledTimes(1);

    await loaded.destroy();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("maps PasswordException to a friendly error and destroys loadingTask", async () => {
    const destroy = vi.fn().mockResolvedValue(undefined);
    const err = Object.assign(new Error("Need password"), { name: "PasswordException" });
    getDocumentMock.mockReturnValue({
      promise: Promise.reject(err),
      destroy,
    });

    await expect(loadPdf(new ArrayBuffer(8))).rejects.toThrow("This PDF is password protected");
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("aborts early when signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(loadPdf(new ArrayBuffer(8), { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(getDocumentMock).not.toHaveBeenCalled();
  });

  it("aborts mid-page loop and destroys loadingTask", async () => {
    const controller = new AbortController();
    const cleanup = vi.fn();
    const destroy = vi.fn().mockResolvedValue(undefined);
    const getPage = vi.fn().mockImplementation(async (pageNumber: number) => {
      if (pageNumber === 1) controller.abort();
      return {
        getTextContent: vi.fn().mockResolvedValue({ items: [{ str: "Page", hasEOL: false }] }),
        cleanup,
      };
    });
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({ numPages: 3, getPage }),
      destroy,
    });

    await expect(loadPdf(new ArrayBuffer(8), { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(getPage).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
