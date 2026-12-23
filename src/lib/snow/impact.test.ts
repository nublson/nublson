import { describe, expect, it, vi } from "vitest";
import { SnowBank } from "./bank";
import { createImpact } from "./impact";
import { createPowder } from "./powder";
import { createRemains } from "./remains";
import { createSnowballs } from "./snowballs";
import type { World } from "./world";

const FRAME = 1 / 60;

/** A ledge 60px clear of a ground 10px deep, carrying 10px of snow. */
function setUp() {
  const world: World = {
    width: 400,
    height: 600,
    ground: new SnowBank(400, () => 10, 1, () => 30),
    ledge: {
      x: 20,
      y: 540,
      bottom: 560,
      width: 360,
      bank: new SnowBank(360, () => 10),
    },
  };
  const powder = createPowder(world);
  const wake = vi.fn();
  const remains = createRemains(world, () => {});
  const snowballs = createSnowballs(world, powder, remains, wake, wake);
  const impact = createImpact(world, snowballs, powder, remains, wake);
  const frame = (y = world.ledge.y) => {
    world.ledge.y = y;
    impact.step(FRAME, FRAME);
    snowballs.step(FRAME, FRAME);
    remains.step(FRAME, FRAME);
  };
  frame();
  frame();
  /** Scrolls the ledge to `y` at `speed` px/s. */
  const scroll = (y: number, speed: number) => {
    const by = Math.sign(y - world.ledge.y) * speed * FRAME;
    while (Math.abs(y - world.ledge.y) > Math.abs(by)) frame(world.ledge.y + by);
    frame(y);
  };
  return { world, remains, snowballs, frame, scroll };
}

const snowOn = (bank: SnowBank | null) =>
  bank ? bank.heights.reduce((sum, h) => sum + h, 0) : 0;

describe("createImpact", () => {
  it("moves the ledge's snow to the ground on the way down", () => {
    const { world, scroll } = setUp();
    const ground = snowOn(world.ground);
    scroll(620, 200);
    expect(snowOn(world.ledge.bank)).toBe(0);
    expect(snowOn(world.ground)).toBeGreaterThan(ground * 1.3);
  });

  it("comes back up bare, and stays so for a moment", () => {
    const { world, scroll } = setUp();
    scroll(620, 200);
    scroll(500, 200);
    world.ledge.bank?.step(FRAME, 45);
    expect(snowOn(world.ledge.bank)).toBeLessThan(1);
  });

  it("merges in a fling that passes the ground within one frame", () => {
    const { world, frame } = setUp();
    frame(540 + 300);
    expect(snowOn(world.ledge.bank)).toBe(0);
  });

  it("leaves the snow alone after a jump to elsewhere", () => {
    const { world, frame } = setUp();
    const before = snowOn(world.ledge.bank);
    frame(540 + 2000);
    expect(snowOn(world.ledge.bank)).toBe(before);
  });

  it("lets a snowman step over to the ground when taken slowly", () => {
    const { world, snowballs, scroll } = setUp();
    snowballs.add({ x: 100, r: 14 });
    const [body] = snowballs.balls;
    snowballs.add({ x: 100, r: 9, y: -33, below: body, gap: 19 });
    scroll(620, 60);
    expect(snowballs.balls).toHaveLength(2);
    expect(snowballs.balls.every((b) => b.place === "ground")).toBe(true);
    expect(snowballs.balls[1].below).toBe(body);
    expect(body.x).toBeCloseTo(120);
    // It stays with the ground when the ledge leaves again.
    scroll(300, 200);
    const { y } = snowballs.onScreen(body);
    expect(y).toBeGreaterThan(world.height - 50);
  });

  it("breaks only the lowest ball of a snowman at a brisk scroll", () => {
    const { snowballs, scroll } = setUp();
    snowballs.add({ x: 100, r: 14 });
    const [body] = snowballs.balls;
    snowballs.add({ x: 100, r: 9, y: -33, below: body, gap: 19 });
    scroll(595, 650);
    expect(snowballs.balls).toHaveLength(1);
    expect(snowballs.balls[0].r).toBe(9);
    expect(snowballs.heaps).toHaveLength(1);
  });

  it("breaks the whole snowman when flung into the ground", () => {
    const { remains, snowballs, frame, scroll } = setUp();
    snowballs.add({ x: 100, r: 14 });
    const [body] = snowballs.balls;
    snowballs.add({ x: 100, r: 9, y: -33, below: body, gap: 19, headFor: 1 });
    scroll(620, 2400);
    expect(snowballs.balls).toHaveLength(0);
    expect(remains.all).toHaveLength(6);
    for (let i = 0; i < 90; i++) frame();
    scroll(300, 200);
    expect(remains.all.every(({ place }) => place === "ground")).toBe(true);
  });
});
