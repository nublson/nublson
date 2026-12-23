import { describe, expect, it } from "vitest";
import { findHills } from "./hills";

const line = (count: number, height: (i: number) => number) =>
  Float32Array.from({ length: count }, (_, i) => height(i));

describe("findHills", () => {
  it("lights each hill from its dip up to its crest", () => {
    // Crests at 50 and 150, dips at 0, 100 and 200.
    const hills = findHills(
      line(201, (i) => 30 - 15 * Math.cos((i / 50) * Math.PI)),
      0,
      200,
    );
    expect(hills).toHaveLength(2);
    expect(hills[0].crest).toBeGreaterThan(45);
    expect(hills[0].crest).toBeLessThan(55);
    expect(hills[1].from).toBeGreaterThan(90);
    expect(hills[1].from).toBeLessThan(110);
    expect(hills[1].strength).toBe(1);
  });

  it("finds none on flat snow", () => {
    expect(findHills(line(80, () => 12), 0, 79)).toEqual([]);
  });

  it("lights the top of a slope that comes in from outside", () => {
    const [hill, ...others] = findHills(line(80, (i) => 90 - i), 0, 79);
    expect(hill.from).toBe(0);
    expect(hill.crest).toBeLessThan(30);
    expect(others).toEqual([]);
  });

  it("doesn't light the cut edge of snow that was swept", () => {
    const swept = line(80, (i) => (i < 20 ? 0 : 90 - i));
    expect(findHills(swept, 20, 79)).toEqual([]);
  });

  it("isn't distracted by small bumps", () => {
    const bumpy = line(101, (i) => i * 0.4 + Math.sin(i * 1.7));
    expect(findHills(bumpy, 0, 100)).toHaveLength(1);
  });
});
