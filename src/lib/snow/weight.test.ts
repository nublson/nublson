import { describe, expect, it } from "vitest";
import { rollingDrag, throwShare, thump } from "./weight";

/** How far a ball rolls from the same push. */
const rolls = (r: number) => 300 / rollingDrag(r);

describe("weight", () => {
  it("rolls big balls further and throws them less far", () => {
    expect(rolls(24)).toBeGreaterThan(rolls(8) * 1.5);
    expect(throwShare(24)).toBeLessThan(throwShare(8) * 0.8);
  });

  it("lands harder the bigger and the faster it is", () => {
    expect(thump(24, 500)).toBeGreaterThan(thump(8, 500));
    expect(thump(24, 500)).toBeGreaterThan(thump(24, 200));
    expect(thump(100, 5000)).toBe(1);
  });
});
