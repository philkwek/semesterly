import { describe, expect, it } from "vitest";
import { isNewerBuild } from "@/lib/updateCheck";

describe("isNewerBuild", () => {
  it("returns false when build ids are the same", () => {
    expect(isNewerBuild("build-abc", { buildId: "build-abc" })).toBe(false);
  });

  it("returns true when the remote build id differs", () => {
    expect(isNewerBuild("build-abc", { buildId: "build-def" })).toBe(true);
  });

  it("returns false when the current build id is null or empty", () => {
    expect(isNewerBuild(null, { buildId: "build-def" })).toBe(false);
    expect(isNewerBuild("", { buildId: "build-def" })).toBe(false);
  });

  it("returns false when the remote buildId is missing", () => {
    expect(isNewerBuild("build-abc", {})).toBe(false);
  });

  it("returns false when the remote buildId is empty", () => {
    expect(isNewerBuild("build-abc", { buildId: "" })).toBe(false);
  });

  it("returns false when the remote buildId is not a string", () => {
    expect(isNewerBuild("build-abc", { buildId: 42 })).toBe(false);
    expect(isNewerBuild("build-abc", { buildId: null })).toBe(false);
    expect(isNewerBuild("build-abc", { buildId: { id: "x" } })).toBe(false);
  });

  it("returns false when the remote payload is null or not an object", () => {
    expect(isNewerBuild("build-abc", null)).toBe(false);
    expect(isNewerBuild("build-abc", undefined)).toBe(false);
    expect(isNewerBuild("build-abc", "build-def")).toBe(false);
    expect(isNewerBuild("build-abc", ["build-def"])).toBe(false);
  });
});
