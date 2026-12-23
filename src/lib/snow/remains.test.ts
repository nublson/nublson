import { describe, expect, it } from "vitest";
import { SnowBank } from "./bank";
import { createRemains, MOST_REMAINS, type Remains } from "./remains";
import type { World } from "./world";

const FRAME = 1 / 60;
const HEAD = { x: 400, y: 260, r: 14 };
const BODY = { x: 400, y: 285, r: 20 };

function setUp(snow = 9) {
  const world: World = {
    width: 800,
    height: 600,
    ground: new SnowBank(800, () => 10),
    ledge: {
      x: 100,
      y: 300,
      bottom: 500,
      width: 600,
      bank: new SnowBank(600, () => snow),
    },
  };
  return { world, remains: createRemains(world, () => {}) };
}

const run = (remains: Remains, seconds: number) => {
  for (let t = 0; t < seconds; t += FRAME) remains.step(FRAME, FRAME);
};

const partsOf = (remains: Remains) => remains.all.map(({ part }) => part).sort();
const EVERYTHING = ["arm", "arm", "carrot", "eye", "eye", "scarf"];

describe("createRemains", () => {
  it("leaves everything a snowman wore on the ledge", () => {
    const { remains } = setUp();
    remains.scatter(HEAD, BODY, 0.3);
    run(remains, 2);
    expect(partsOf(remains)).toEqual(EVERYTHING);
    for (const piece of remains.all) {
      expect(piece).toMatchObject({ mode: "resting", place: "ledge" });
    }
  });

  it("covers it with snow in time, and shows it again when that is swept", () => {
    const { world, remains } = setUp();
    remains.scatter(HEAD, BODY, 0.3);
    run(remains, 30);
    expect(remains.all.some(remains.isCovered)).toBe(false);
    run(remains, 150);
    expect(remains.all.every(remains.isCovered)).toBe(true);
    expect(remains.all).toHaveLength(6);
    world.ledge.bank!.sweep(0, 600);
    run(remains, 0.1);
    expect(remains.all.some(remains.isCovered)).toBe(false);
  });

  it("never covers it while there is no snow", () => {
    const { remains } = setUp(0);
    remains.scatter(HEAD, BODY, 0.3);
    run(remains, 90);
    expect(remains.all.some(remains.isCovered)).toBe(false);
  });

  it("keeps it on top of the snow at the bottom, however long it snows", () => {
    const { world, remains } = setUp();
    remains.scatter({ ...HEAD, x: 40, y: 500 }, { ...BODY, x: 40, y: 520 }, 0.2);
    run(remains, 2);
    for (let i = 0; i < world.ground.heights.length; i++) world.ground.give(i, 30);
    run(remains, 120);
    expect(partsOf(remains)).toEqual(EVERYTHING);
    for (const piece of remains.all) {
      expect(piece.place).toBe("ground");
      expect(-piece.y).toBeGreaterThan(world.ground.heightAt(piece.x));
    }
  });

  it("falls to the bottom when it is pushed over the edge", () => {
    const { remains } = setUp();
    remains.setOut([
      { part: "carrot", place: "ledge", at: 0.98, size: 14, rot: 0, cover: 0 },
    ]);
    remains.nudge(580, 598);
    run(remains, 2);
    expect(remains.all[0].place).toBe("ground");
  });

  it("goes down with the ledge, and stays there when that comes back", () => {
    const { world, remains } = setUp();
    remains.scatter(HEAD, BODY, 0.3);
    run(remains, 2);
    world.ledge.y = 595;
    remains.toGround(0.8);
    run(remains, 2);
    world.ledge.y = 300;
    run(remains, 1);
    expect(partsOf(remains)).toEqual(EVERYTHING);
    expect(remains.all.every(({ place }) => place === "ground")).toBe(true);
  });

  it("doesn't lose what is thrown at the side of the screen", () => {
    const { remains } = setUp();
    remains.scatter(HEAD, BODY, 0.3);
    remains.pickUp(remains.all[0]);
    Object.assign(remains.all[0], { mode: "air", vx: 1600, vy: -800 });
    run(remains, 3);
    const { x } = remains.onScreen(remains.all[0]);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(800);
  });

  it("lets the oldest pieces go when there are too many", () => {
    const { remains } = setUp();
    remains.scatter(HEAD, BODY, 0.3);
    const [oldest] = remains.all;
    for (let i = 0; i < 9; i++) remains.scatter(HEAD, BODY, 0.3);
    run(remains, 2);
    expect(remains.all).toHaveLength(MOST_REMAINS);
    expect(remains.all).not.toContain(oldest);
  });

  it("puts kept pieces back where they were", () => {
    const { remains } = setUp();
    remains.scatter(HEAD, BODY, 0.3);
    run(remains, 3);
    const kept = remains.kept();
    remains.clear();
    expect(remains.all).toHaveLength(0);
    remains.setOut(kept);
    expect(remains.kept()).toEqual(kept);
  });
});
