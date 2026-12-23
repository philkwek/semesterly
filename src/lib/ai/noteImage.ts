"use client";

// Browser-side note photo import: decode, scale down, flatten onto white and
// encode as JPEG for the transcription route.

import { AI_LIMITS } from "@/lib/ai/contract";
import { canvasToJpeg, fitWithin, releaseCanvas } from "@/lib/ai/imageEncode";

export async function photoToJpeg(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Couldn't open this photo. Try a JPEG or PNG.");
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, AI_LIMITS.noteImageMaxEdge);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Couldn't open this photo. Try a JPEG or PNG.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const jpeg = canvasToJpeg(canvas);
      if (!jpeg) throw new Error("This photo is too large to send");
      return jpeg.dataUrl;
    } finally {
      releaseCanvas(canvas);
    }
  } finally {
    bitmap.close();
  }
}
