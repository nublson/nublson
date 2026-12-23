import { describe, expect, it } from "vitest";
import { stir, type Gust } from "./gust";

const still = (x: number, y: number) => ({ x, y, vx: 0, vy: 0 });
const right: Gust = { x: 0, y: 0, vx: 900, vy: 0, reach: 80 };

describe("stir", () => {
  it("carries nearby flakes along and curls them away to their own side", () => {
    const above = still(5, -20);
    const below = still(5, 20);
    stir(above, right, 1 / 60);
    stir(below, right, 1 / 60);
    expect(above.vx).toBeGreaterThan(0);
    expect(above.vy).toBeLessThan(0);
    expect(below.vy).toBeGreaterThan(0);
  });

  it("leaves flakes alone when it is slow or far away", () => {
    const near = still(5, 5);
    const far = still(200, 0);
    stir(near, { ...right, vx: 60 }, 1 / 60);
    stir(far, right, 1 / 60);
    expect([near.vx, near.vy, far.vx, far.vy]).toEqual([0, 0, 0, 0]);
  });

  it("never flings a flake off the screen", () => {
    const flake = still(1, 1);
    for (let i = 0; i < 60; i++) stir(flake, { ...right, vx: 9000 }, 1 / 30);
    expect(Math.hypot(flake.vx, flake.vy)).toBeLessThan(320);
  });
});
