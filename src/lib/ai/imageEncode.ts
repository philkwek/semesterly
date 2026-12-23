// Browser-side canvas and JPEG encoding helpers shared by PDF page rendering
// and note photo import. Safe to import in node tests as long as no DOM
// globals are touched.

import { AI_LIMITS } from "@/lib/ai/contract";

/** Number of decoded bytes in a base64 data URL. */
export function decodedBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/** Free the backing store of a canvas. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

const JPEG_QUALITIES = [AI_LIMITS.imageJpegQuality, 0.6, 0.45];

/** Encode a canvas as JPEG, lowering quality until it fits AI_LIMITS.maxImageBytes. */
export function canvasToJpeg(canvas: HTMLCanvasElement): { dataUrl: string; bytes: number } | null {
  for (const quality of JPEG_QUALITIES) {
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    const bytes = decodedBytes(dataUrl);
    if (bytes <= AI_LIMITS.maxImageBytes) return { dataUrl, bytes };
  }
  return null;
}

/** Scale width and height to fit within maxEdge, keeping the aspect ratio. */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
