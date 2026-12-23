import { describe, expect, it } from "vitest";
import {
  alarmOf,
  balanceOf,
  isCrushed,
  land,
  ROLLS_OFF_AT,
  SAFE_SWAY,
  stepLean,
  type Lean,
} from "./balance";

/** Seconds until the upper ball rolls off, or null if it is still up after 10. */
function secondsUntilFall(lean: Lean, upper: number, lower: number) {
  for (let t = 0; t < 10; t += 1 / 60) {
    stepLean(lean, upper, lower, 0, 1 / 60);
    if (Math.abs(lean.angle) > ROLLS_OFF_AT) return t;
  }
  return null;
}

describe("balance", () => {
  it.each([
    ["a smaller ball", 12, 20],
    ["an equal ball", 16, 16],
    ["a slightly bigger ball", 20, 16],
  ])("holds %s that lands near the middle", (_label, upper, lower) => {
    const lean = land(0.15, 0);
    expect(secondsUntilFall(lean, upper, lower)).toBeNull();
    expect(balanceOf(lean, upper, lower)).toBe("steady");
    expect(Math.abs(lean.spin)).toBeLessThan(0.01);
  });

  it("lets a big ball teeter on a small one, then roll off", () => {
    const seconds = secondsUntilFall(land(0, 0), 24, 16);
    expect(seconds).toBeGreaterThan(0.4);
    expect(seconds).toBeLessThan(4);
  });

  it("falls to the side it leans to", () => {
    const left = land(-0.1, 0);
    secondsUntilFall(left, 24, 16);
    expect(left.angle).toBeLessThan(0);
  });

  it("drops a ball that lands too far off centre", () => {
    expect(secondsUntilFall(land(0.8, 0), 16, 16)).toBeLessThan(1);
  });

  it("topples when it is knocked hard, not when it is nudged", () => {
    expect(secondsUntilFall(land(0, 1), 16, 16)).toBeNull();
    expect(secondsUntilFall(land(0, 8), 16, 16)).not.toBeNull();
  });

  it("crushes a ball under far too much weight", () => {
    expect(isCrushed(16, [16, 16])).toBe(false);
    expect(isCrushed(10, [20])).toBe(true);
  });

  it("is calm when it sits well, and scared when it is about to go", () => {
    expect(alarmOf({ angle: 0.05, spin: 0, rest: 0.05 }, 14, 16)).toBe(0);
    expect(alarmOf(land(0, 0), 24, 16)).toBeGreaterThan(0.5);
    expect(alarmOf(land(0, 4), 16, 16)).toBe(1);
    expect(alarmOf(land(0.9, 0), 16, 16)).toBe(1);
  });

  it.each([
    [12, 20],
    [16, 16],
    [20, 16],
  ])("sways a ball of %i on %i without dropping it", (upper, lower) => {
    for (const knock of [SAFE_SWAY, -SAFE_SWAY]) {
      const lean = land(0.15, 0);
      secondsUntilFall(lean, upper, lower);
      lean.spin = knock;
      expect(secondsUntilFall(lean, upper, lower)).toBeNull();
    }
  });
});
