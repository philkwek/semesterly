import { describe, expect, it } from "vitest";
import { project, rubberband } from "./motion";

describe("project", () => {
  it("returns 0 for zero velocity", () => {
    expect(project(0)).toBe(0);
  });

  it("preserves sign for positive and negative velocities", () => {
    expect(project(500)).toBeGreaterThan(0);
    expect(project(-500)).toBeLessThan(0);
    expect(project(500)).toBeCloseTo(-project(-500), 6);
  });

  it("scales proportionally with velocity and increases with higher decelerationRate", () => {
    const v1 = project(1000, 0.99);
    const v2 = project(2000, 0.99);
    expect(v2).toBeCloseTo(v1 * 2, 6);

    const snappy = project(1000, 0.99);
    const normal = project(1000, 0.998);
    expect(normal).toBeGreaterThan(snappy);
  });
});

describe("rubberband", () => {
  it("returns 0 when dimension <= 0", () => {
    expect(rubberband(50, 0)).toBe(0);
    expect(rubberband(50, -100)).toBe(0);
  });

  it("resists progressively and approaches dimension as an asymptote", () => {
    const dim = 200;
    const small = rubberband(20, dim);
    const medium = rubberband(100, dim);
    const huge = rubberband(100_000, dim);

    expect(small).toBeGreaterThan(0);
    expect(small).toBeLessThan(20);
    expect(medium).toBeGreaterThan(small);
    expect(medium).toBeLessThan(dim);
    expect(huge).toBeLessThan(dim);
    expect(huge).toBeGreaterThan(dim * 0.99);
  });

  it("is symmetric for negative overshoots", () => {
    expect(rubberband(-40, 200)).toBeCloseTo(-rubberband(40, 200), 6);
  });
});
