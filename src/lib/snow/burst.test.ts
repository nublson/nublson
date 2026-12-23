import { afterEach, describe, expect, it, vi } from "vitest";
import { SnowBank } from "./bank";
import { createBursts, crumbleSeconds } from "./burst";
import { createPowder } from "./powder";
import type { World } from "./world";

const STEP = 1 / 60;

function setUp() {
  const world: World = {
    width: 800,
    height: 600,
    ground: new SnowBank(800, () => 10),
    ledge: {
      x: 100,
      y: 300,
      bottom: 500,
      width: 600,
      bank: new SnowBank(600, () => 8),
    },
  };
  const powder = createPowder(world);
  return { world, powder, bursts: createBursts(world, powder, () => {}) };
}

const ball = (r: number, vy = 900, vx = 0) => ({
  x: 400,
  y: 300 - r,
  vx,
  vy,
  r,
  rot: 0,
  seed: 3,
});

const snowOn = (bank: SnowBank | null) =>
  bank ? bank.heights.reduce((sum, h) => sum + h, 0) : 0;

/** How long the ball takes to go in, and until all of it has settled. */
const timeOf = (r: number, vy = 900) => {
  const { bursts } = setUp();
  bursts.intoSnow(ball(r, vy), "ledge");
  let goingIn = 0;
  let seconds = 0;
  for (; bursts.active && seconds < 5; seconds += STEP / 4) {
    bursts.step(STEP / 4);
    if (bursts.cores.length > 0) goingIn = seconds;
  }
  return { goingIn, seconds };
};

describe("createBursts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("takes longer to break a big ball than a small one", () => {
    const small = timeOf(8);
    const big = timeOf(28);
    expect(big.goingIn).toBeGreaterThan(small.goingIn * 2.5);
    expect(big.seconds).toBeGreaterThan(small.seconds * 1.4);
    expect(big.seconds).toBeLessThan(1.6);
  });

  it("goes in quicker the harder it hits", () => {
    expect(timeOf(20, 1400).goingIn).toBeLessThan(timeOf(20, 700).goingIn);
  });

  it("breaks a big ball into more and larger chunks", () => {
    const chunksOf = (r: number) => {
      const { bursts } = setUp();
      bursts.inAir(ball(r));
      return bursts.chunks.map((chunk) => chunk.r);
    };
    const small = chunksOf(8);
    const big = chunksOf(28);
    expect(big.length).toBeGreaterThan(small.length * 1.5);
    expect(Math.max(...big)).toBeGreaterThan(Math.max(...small));
    expect(crumbleSeconds(10)).toBeGreaterThan(crumbleSeconds(2) * 2);
  });

  it("throws the chunks on the way the ball was going", () => {
    const { bursts } = setUp();
    bursts.inAir(ball(20, 800, 600));
    const { chunks } = bursts;
    const mean = chunks.reduce((sum, { vx }) => sum + vx, 0) / chunks.length;
    expect(mean).toBeGreaterThan(150);
  });

  it("leaves its snow on the ledge, spread out rather than in a peak", () => {
    const { bursts, world } = setUp();
    const before = snowOn(world.ledge.bank);
    bursts.intoSnow(ball(24), "ledge");
    while (bursts.active) bursts.step(STEP);
    expect(snowOn(world.ledge.bank)).toBeGreaterThan(before);
    expect(Math.max(...world.ledge.bank!.heights)).toBeLessThan(8 + 24);
  });

  it("never throws anything out from under the ledge", () => {
    const { bursts, powder } = setUp();
    // So fast that it was already past the edge.
    bursts.intoSnow({ ...ball(8, 1500), y: 310 }, "ledge");
    expect(powder.grains.every(({ y }) => y <= 300)).toBe(true);
    for (let i = 0; i < 12; i++) {
      bursts.step(STEP);
      for (const { mode, y } of bursts.chunks) {
        if (mode === "air") expect(y).toBeLessThan(300);
      }
    }
  });

  it("drops a chunk that slides off the end of the ledge", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { bursts, world } = setUp();
    // Right at the end, and fast enough to go over it.
    bursts.intoSnow({ ...ball(24, 900, 500), x: 690 }, "ledge");
    const before = snowOn(world.ground);
    const slidOff = new Set<object>();
    const lying = new Set<object>();
    for (let i = 0; i < 600 && bursts.active; i++) {
      bursts.step(STEP);
      for (const chunk of bursts.chunks) {
        if (chunk.mode === "air") {
          if (lying.has(chunk)) slidOff.add(chunk);
        } else if (chunk.place === "ledge") {
          lying.add(chunk);
          expect(chunk.x).toBeGreaterThanOrEqual(0);
          expect(chunk.x).toBeLessThanOrEqual(600);
        }
      }
    }
    expect(slidOff.size).toBeGreaterThan(0);
    expect(bursts.active).toBe(false);
    expect(snowOn(world.ground)).toBeGreaterThan(before);
  });

  it("breaks up on the ground as well", () => {
    const { bursts, world } = setUp();
    const before = snowOn(world.ground);
    bursts.intoSnow({ ...ball(20), y: 580 }, "ground");
    expect(bursts.cores).toHaveLength(1);
    while (bursts.active) bursts.step(STEP);
    expect(snowOn(world.ground)).toBeGreaterThan(before);
  });
});
