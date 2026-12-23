import { describe, expect, it } from "vitest";
import { Slump, type Piece } from "./slump";

const piece = (y: number, r: number): Piece => ({ x: 100, y, r, rot: 0, seed: 1 });
const tower = () =>
  new Slump([piece(-16, 16), piece(-42, 16), piece(-66, 14), piece(-88, 12)], 900);

describe("Slump", () => {
  it("cracks first, then drops, over about a third of a second", () => {
    const slump = tower();
    expect(slump.step(0.04)).toBe(0);
    expect(slump.shapeOf(3).y).toBeCloseTo(-88);
    let seconds = 0.04;
    while (!slump.done) {
      slump.step(1 / 120);
      seconds += 1 / 120;
    }
    expect(seconds).toBeGreaterThan(0.25);
    expect(seconds).toBeLessThan(0.4);
  });

  it("hands over exactly the snow it was given, whatever the frame rate", () => {
    for (const dt of [1 / 120, 1 / 30]) {
      const slump = tower();
      let total = 0;
      while (!slump.done) total += slump.step(dt);
      expect(total).toBeCloseTo(900);
    }
  });

  it("leaves every piece flat on the ledge", () => {
    const slump = tower();
    slump.step(1);
    slump.pieces.forEach(({ r }, i) => {
      const { y, scaleY } = slump.shapeOf(i);
      expect(y + r * scaleY).toBeCloseTo(0);
      expect(scaleY).toBeLessThan(0.2);
    });
  });
});
