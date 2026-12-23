import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SnowBank } from "./bank";
import { createPowder } from "./powder";
import { createRemains } from "./remains";
import { createSnowballs, type Snowballs } from "./snowballs";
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
  const remains = createRemains(world, () => {});
  const snowballs = createSnowballs(world, powder, remains, () => {}, () => {});
  return { world, powder, remains, snowballs };
}

const run = (snowballs: Snowballs, seconds: number) => {
  for (let t = 0; t < seconds; t += STEP) snowballs.step(STEP, STEP);
};

/** Lets a ball fall on the middle of the ledge from just above what's there. */
const drop = (snowballs: Snowballs, r: number, offset = 0, vy = 0) => {
  const top = Math.min(
    0,
    ...snowballs.balls.map((ball) => ball.y - ball.r),
  );
  snowballs.add({
    mode: "air",
    x: 400 + offset,
    y: 300 + top - r - 6,
    vy,
    r,
  });
};

describe("createSnowballs", () => {
  beforeEach(() => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stacks a smaller ball on a bigger one, as a snowman with a head", () => {
    const { snowballs } = setUp();
    drop(snowballs, 26);
    run(snowballs, 1);
    drop(snowballs, 16);
    run(snowballs, 2);
    const [body, head] = snowballs.balls;
    expect(snowballs.balls).toHaveLength(2);
    expect(head.below).toBe(body);
    expect(head.headFor).toBeGreaterThan(0.25);
    expect(body.headFor).toBe(0);
    expect(snowballs.moving).toBe(false);
  });

  it("lets a ball that lands too far to the side roll off", () => {
    const { snowballs } = setUp();
    drop(snowballs, 22);
    run(snowballs, 1);
    drop(snowballs, 20, 22);
    run(snowballs, 4);
    expect(snowballs.balls.every((ball) => ball.below === null)).toBe(true);
  });

  it("brings the whole snowman down with one ball too many", () => {
    const { remains, snowballs } = setUp();
    for (const r of [28, 20, 13]) {
      drop(snowballs, r);
      run(snowballs, 1.5);
    }
    expect(snowballs.balls).toHaveLength(3);
    drop(snowballs, 10);
    for (let i = 0; i < 60 && snowballs.heaps.length === 0; i++) {
      snowballs.step(STEP, STEP);
    }
    expect(snowballs.balls).toHaveLength(0);
    expect(snowballs.heaps).toHaveLength(1);
    // What it wore is left behind, and the snow becomes a heap.
    expect(remains.all).toHaveLength(6);
    run(snowballs, 3);
    expect(snowballs.heaps).toHaveLength(0);
  });

  it("shatters a ball that lands too hard, into a mound", () => {
    const { snowballs, world, powder } = setUp();
    const before = world.ledge.bank!.heightAt(300);
    drop(snowballs, 20, 0, 1200);
    snowballs.step(STEP, STEP);
    expect(snowballs.balls).toHaveLength(0);
    expect(powder.active).toBe(true);
    run(snowballs, 2);
    expect(world.ledge.bank!.heightAt(300)).toBeGreaterThan(before);
  });

  it("drops what stood on a ball that is picked up", () => {
    const { remains, snowballs } = setUp();
    drop(snowballs, 26);
    run(snowballs, 1);
    drop(snowballs, 16);
    run(snowballs, 1);
    const [body, head] = snowballs.balls;
    snowballs.pickUp(body);
    expect(remains.all).toHaveLength(6);
    expect(body.mode).toBe("held");
    expect(head.mode).toBe("air");
    expect(head.below).toBeNull();
  });

  it("leaves nothing behind when a head is lifted off gently", () => {
    const { remains, snowballs } = setUp();
    drop(snowballs, 26);
    run(snowballs, 1);
    drop(snowballs, 16);
    run(snowballs, 1);
    snowballs.pickUp(snowballs.balls[1]);
    expect(remains.all).toHaveLength(0);
  });

  it("never topples a well-stacked snowman by tossing it", () => {
    const { snowballs } = setUp();
    drop(snowballs, 26);
    run(snowballs, 1);
    drop(snowballs, 16);
    run(snowballs, 2);
    const [body, head] = snowballs.balls;
    snowballs.toss(body, 1);
    run(snowballs, 0.1);
    expect(body.hop).toBeGreaterThan(0);
    run(snowballs, 3);
    expect(body.hop).toBe(0);
    expect(head.below).toBe(body);
  });

  it("puts a kept snowman back as it stood", () => {
    const { snowballs } = setUp();
    drop(snowballs, 26);
    run(snowballs, 1);
    drop(snowballs, 16);
    run(snowballs, 2);
    const kept = snowballs.resting();
    snowballs.clear();
    expect(snowballs.balls).toHaveLength(0);
    snowballs.setOut(kept);
    expect(snowballs.resting()).toEqual(kept);
    run(snowballs, 1);
    expect(snowballs.balls[1].below).toBe(snowballs.balls[0]);
  });

  it("caps a ball left alone, and shakes the cap off when it rolls", () => {
    const { snowballs } = setUp();
    snowballs.add({ x: 300, r: 15 });
    run(snowballs, 10);
    expect(snowballs.balls[0].cap).toBeGreaterThan(0.15);
    snowballs.balls[0].vx = 200;
    snowballs.step(STEP, STEP);
    expect(snowballs.balls[0].cap).toBe(0);
  });

  it("adds a ball that rolls off the ledge to the ground", () => {
    const { snowballs, world } = setUp();
    snowballs.add({ x: 595, r: 14, vx: 300 });
    const heap = vi.spyOn(world.ground, "heap");
    run(snowballs, 3);
    expect(snowballs.balls).toHaveLength(0);
    expect(heap).toHaveBeenCalledOnce();
  });
});
