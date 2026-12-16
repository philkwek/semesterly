import { describe, expect, it } from "vitest";
import { accentCss, accentTokens, hexToOklch, normalizeAccent } from "./accent";
import { mergeSettings } from "@/data/backend";

describe("normalizeAccent", () => {
  it("accepts 6-digit hex and lowercases it", () => {
    expect(normalizeAccent("#0A84FF")).toBe("#0a84ff");
  });

  it("rejects anything else", () => {
    expect(normalizeAccent(null)).toBeNull();
    expect(normalizeAccent("#fff")).toBeNull();
    expect(normalizeAccent("blue")).toBeNull();
    expect(normalizeAccent("#0a84ff; } body { display:none")).toBeNull();
    expect(normalizeAccent(42)).toBeNull();
  });
});

describe("hexToOklch", () => {
  it("maps white and black to the lightness extremes", () => {
    expect(hexToOklch("#ffffff").l).toBeCloseTo(1, 3);
    expect(hexToOklch("#000000").l).toBeCloseTo(0, 3);
    expect(hexToOklch("#808080").c).toBeLessThan(0.001);
  });

  it("matches a known value for pure red", () => {
    const red = hexToOklch("#ff0000");
    expect(red.l).toBeCloseTo(0.628, 2);
    expect(red.c).toBeCloseTo(0.258, 2);
    expect(red.h).toBeCloseTo(29.2, 0);
  });
});

describe("accentTokens", () => {
  it("clamps lightness so light mode stays dark enough and dark mode light enough", () => {
    const yellow = accentTokens("#ffd60a");
    const navy = accentTokens("#0b1a4a");
    const lightL = (s: string) => parseFloat(s.slice("oklch(".length));
    expect(lightL(yellow.light.accent)).toBeLessThanOrEqual(58);
    expect(lightL(navy.dark.accent)).toBeGreaterThanOrEqual(70);
  });
});

describe("accentCss", () => {
  it("is empty for the default accent", () => {
    expect(accentCss(null)).toBe("");
    expect(accentCss("not-a-colour")).toBe("");
  });

  it("overrides both theme blocks", () => {
    const css = accentCss("#0a84ff");
    expect(css).toContain('html[data-theme="light"]{--accent:oklch(');
    expect(css).toContain('html[data-theme="dark"]{--accent:oklch(');
    expect(css).toContain("--accent-soft:");
  });
});

describe("mergeSettings accentColor", () => {
  it("defaults to null for legacy settings", () => {
    expect(mergeSettings({ theme: "dark" }).accentColor).toBeNull();
  });

  it("keeps a valid stored colour and drops an invalid one", () => {
    expect(mergeSettings({ accentColor: "#30D158" }).accentColor).toBe("#30d158");
    expect(mergeSettings({ accentColor: "red" }).accentColor).toBeNull();
  });
});
