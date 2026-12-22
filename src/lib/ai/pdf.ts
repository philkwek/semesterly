"use client";

// Browser-side PDF loading helpers for outline import. pdfjs-dist is imported
// lazily inside loadPdf() so server builds and node tests never load it.

import { AI_LIMITS } from "@/lib/ai/contract";
import { hasUsableTextLayer, isLikelyRelevant } from "@/lib/ai/pdfText";

export interface PdfPageInfo {
  pageNumber: number;
  text: string;
  hasText: boolean;
  likelyRelevant: boolean;
}

export interface LoadedPdf {
  numPages: number;
  pages: PdfPageInfo[];
  renderThumbnail(pageNumber: number, maxEdge?: number): Promise<string>;
  renderJpeg(pageNumber: number): Promise<{ dataUrl: string; bytes: number }>;
  destroy(): Promise<void>;
}

let workerConfigured = false;

/** Point pdfjs at its bundled worker once, using a bundler-resolved URL. */
function configureWorker(pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs")): void {
  if (workerConfigured) return;
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  workerConfigured = true;
}

function isPasswordError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { name?: string }).name === "PasswordException";
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** Number of decoded bytes in a base64 data URL. */
function decodedBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function makeAbortError(): Error {
  const err = new Error("Aborted");
  err.name = "AbortError";
  return err;
}

/**
 * Load a PDF in the browser, extract per-page text, and return rendering
 * helpers bound to the open document. The caller must call destroy().
 */
export async function loadPdf(
  file: File | ArrayBuffer,
  opts?: { signal?: AbortSignal },
): Promise<LoadedPdf> {
  if (opts?.signal?.aborted) throw makeAbortError();
  const data = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
  if (opts?.signal?.aborted) throw makeAbortError();
  // The legacy build still runs on older iPhones.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  configureWorker(pdfjs);

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(data) });
  let doc: Awaited<typeof loadingTask.promise>;
  try {
    doc = await loadingTask.promise;
  } catch (err) {
    await loadingTask.destroy().catch(() => undefined);
    if (isPasswordError(err)) throw new Error("This PDF is password protected");
    throw new Error("Couldn't read this PDF");
  }

  const pages: PdfPageInfo[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      if (opts?.signal?.aborted) throw makeAbortError();
      const page = await doc.getPage(pageNumber);
      let text = "";
      try {
        const content = await page.getTextContent();
        for (const item of content.items) {
          if ("str" in item) {
            if (item.str.length > 0 && text.length > 0 && !/\s$/.test(text) && !/^\s/.test(item.str)) {
              text += " ";
            }
            text += item.str;
            if (item.hasEOL) text += "\n";
          }
        }
      } finally {
        page.cleanup();
      }
      pages.push({
        pageNumber,
        text,
        hasText: hasUsableTextLayer(text),
        likelyRelevant: isLikelyRelevant(text),
      });
    }
  } catch (err) {
    await loadingTask.destroy().catch(() => undefined);
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new Error("Couldn't read this PDF");
  }

  /** Render one page onto a white canvas whose longest edge is maxEdge px. */
  async function renderPageToCanvas(pageNumber: number, maxEdge: number): Promise<HTMLCanvasElement> {
    const page = await doc.getPage(pageNumber);
    try {
      const base = page.getViewport({ scale: 1 });
      const longest = Math.max(base.width, base.height);
      const scale = longest > 0 ? maxEdge / longest : 1;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        releaseCanvas(canvas);
        throw new Error("Couldn't read this PDF");
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      try {
        await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      } catch {
        releaseCanvas(canvas);
        throw new Error("Couldn't read this PDF");
      }
      return canvas;
    } finally {
      page.cleanup();
    }
  }

  return {
    numPages: doc.numPages,
    pages,
    async renderThumbnail(pageNumber: number, maxEdge = 160): Promise<string> {
      const canvas = await renderPageToCanvas(pageNumber, maxEdge);
      try {
        return canvas.toDataURL("image/jpeg", 0.7);
      } finally {
        releaseCanvas(canvas);
      }
    },
    async renderJpeg(pageNumber: number): Promise<{ dataUrl: string; bytes: number }> {
      const canvas = await renderPageToCanvas(pageNumber, AI_LIMITS.imageMaxEdge);
      try {
        const qualities = [AI_LIMITS.imageJpegQuality, 0.6, 0.45];
        let dataUrl = canvas.toDataURL("image/jpeg", qualities[0]);
        let bytes = decodedBytes(dataUrl);
        for (let i = 1; i < qualities.length && bytes > AI_LIMITS.maxImageBytes; i++) {
          dataUrl = canvas.toDataURL("image/jpeg", qualities[i]);
          bytes = decodedBytes(dataUrl);
        }
        if (bytes > AI_LIMITS.maxImageBytes) {
          throw new Error(`Page ${pageNumber} is too large to send`);
        }
        return { dataUrl, bytes };
      } finally {
        releaseCanvas(canvas);
      }
    },
    async destroy(): Promise<void> {
      await loadingTask.destroy();
    },
  };
}
