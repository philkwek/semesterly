import { describe, expect, it, vi } from "vitest";
import { AI_LIMITS } from "@/lib/ai/contract";
import { canvasToJpeg, decodedBytes, fitWithin } from "./imageEncode";

describe("decodedBytes", () => {
  it("counts bytes in a base64 data URL, allowing for padding", () => {
    expect(decodedBytes("data:image/jpeg;base64,AAAA")).toBe(3);
    expect(decodedBytes("data:image/jpeg;base64,AAA=")).toBe(2);
    expect(decodedBytes("data:image/jpeg;base64,AA==")).toBe(1);
  });

  it("accepts raw base64 and an empty payload", () => {
    expect(decodedBytes("AAAA")).toBe(3);
    expect(decodedBytes("data:image/jpeg;base64,")).toBe(0);
  });
});

describe("fitWithin", () => {
  it("downscales a landscape image to the max edge", () => {
    expect(fitWithin(2000, 1000, 1000)).toEqual({ width: 1000, height: 500 });
  });

  it("downscales a portrait image to the max edge", () => {
    expect(fitWithin(1000, 2000, 1000)).toEqual({ width: 500, height: 1000 });
  });

  it("never enlarges an image already within the max edge", () => {
    expect(fitWithin(400, 300, 1600)).toEqual({ width: 400, height: 300 });
    expect(fitWithin(1024, 768, 1024)).toEqual({ width: 1024, height: 768 });
  });

  it("rounds dimensions and keeps both at least 1", () => {
    expect(fitWithin(1000, 333, 500)).toEqual({ width: 500, height: 167 });
    expect(fitWithin(10000, 1, 100)).toEqual({ width: 100, height: 1 });
    expect(fitWithin(1, 10000, 100)).toEqual({ width: 1, height: 100 });
  });
});

describe("canvasToJpeg", () => {
  const small = "data:image/jpeg;base64,AAAA";
  const large = `data:image/jpeg;base64,${"A".repeat(1_400_000)}`;

  it("uses the first quality when the image already fits", () => {
    const toDataURL = vi.fn().mockReturnValue(small);
    const canvas = { toDataURL } as unknown as HTMLCanvasElement;

    expect(canvasToJpeg(canvas)).toEqual({ dataUrl: small, bytes: 3 });
    expect(toDataURL.mock.calls).toEqual([["image/jpeg", AI_LIMITS.imageJpegQuality]]);
  });

  it("lowers quality until the image fits", () => {
    const toDataURL = vi.fn().mockReturnValueOnce(large).mockReturnValueOnce(small);
    const canvas = { toDataURL } as unknown as HTMLCanvasElement;

    expect(canvasToJpeg(canvas)).toEqual({ dataUrl: small, bytes: 3 });
    expect(toDataURL.mock.calls).toEqual([
      ["image/jpeg", AI_LIMITS.imageJpegQuality],
      ["image/jpeg", 0.6],
    ]);
  });

  it("returns null when every quality is over the byte limit", () => {
    const toDataURL = vi.fn().mockReturnValue(large);
    const canvas = { toDataURL } as unknown as HTMLCanvasElement;

    expect(canvasToJpeg(canvas)).toBeNull();
    expect(toDataURL.mock.calls).toEqual([
      ["image/jpeg", AI_LIMITS.imageJpegQuality],
      ["image/jpeg", 0.6],
      ["image/jpeg", 0.45],
    ]);
  });
});
