import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SnowBank } from "./bank";
import { createHand } from "./hand";
import { createPowder } from "./powder";
import { createRemains } from "./remains";
import { createSnowballs } from "./snowballs";
import type { World } from "./world";

const root = document.documentElement;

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
      bank: new SnowBank(600, () => 12),
    },
  };
  const powder = createPowder(world);
  const remains = createRemains(world, () => {});
  const snowballs = createSnowballs(world, powder, remains, () => {}, () => {});
  const onPlay = vi.fn();
  const hand = createHand(
    world,
    snowballs,
    powder,
    remains,
    () => {},
    () => {},
    onPlay,
  );
  return { world, remains, snowballs, hand, onPlay };
}

const send = (
  type: string,
  clientX: number,
  clientY: number,
  pointerType = "mouse",
  target: EventTarget = document.body,
) => {
  const event = new PointerEvent(type, {
    clientX,
    clientY,
    pointerType,
    isPrimary: true,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
};

const drag = (fromX: number, toX: number, y: number, pointerType = "mouse") => {
  const way = Math.sign(toX - fromX);
  for (let x = fromX; (toX - x) * way >= 0; x += way * 6) {
    send("pointermove", x, y, pointerType);
  }
};

describe("createHand", () => {
  let current: ReturnType<typeof setUp>;
  beforeEach(() => {
    current = setUp();
  });
  afterEach(() => {
    current.hand.stop();
    document.body.innerHTML = "";
  });

  it("rolls the snow it is dragged through into a growing ball", () => {
    const { snowballs, onPlay } = current;
    drag(200, 260, 296);
    expect(snowballs.balls).toHaveLength(1);
    const early = snowballs.balls[0].r;
    drag(260, 500, 296);
    expect(snowballs.balls).toHaveLength(1);
    expect(snowballs.balls[0].r).toBeGreaterThan(early);
    expect(onPlay).toHaveBeenCalled();
  });

  it("leaves the ledge alone when it passes well above it", () => {
    drag(200, 500, 200);
    expect(current.snowballs.balls).toHaveLength(0);
    expect(current.onPlay).not.toHaveBeenCalled();
  });

  it("carries a ball until it is let go, and swallows that click", () => {
    const { snowballs, hand } = current;
    snowballs.add({ x: 300, r: 15 });
    const down = send("pointerdown", 402, 287);
    const [ball] = snowballs.balls;
    expect(down.defaultPrevented).toBe(true);
    expect(ball.mode).toBe("held");
    expect(root.dataset.snowCursor).toBe("grabbing");
    send("pointermove", 452, 187);
    hand.step(1 / 60);
    expect(ball.x).toBeCloseTo(450);
    expect(ball.y).toBeCloseTo(185);
    send("pointerup", 452, 187);
    expect(ball.mode).toBe("air");
    expect(root.dataset.snowCursor).toBeUndefined();

    const click = () =>
      new MouseEvent("click", { detail: 1, bubbles: true, cancelable: true });
    const first = click();
    document.body.dispatchEvent(first);
    expect(first.defaultPrevented).toBe(true);
    const second = click();
    document.body.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
  });

  it("forgives a near miss by a finger, but not by a mouse", () => {
    const { snowballs } = current;
    snowballs.add({ x: 300, r: 6 });
    send("pointerdown", 415, 292);
    expect(snowballs.balls[0].mode).toBe("resting");
    send("pointerdown", 415, 292, "touch");
    expect(snowballs.balls[0].mode).toBe("held");
  });

  it("carries a piece of a snowman, but leaves one over a link alone", () => {
    const { remains, hand } = current;
    remains.setOut([
      { part: "carrot", place: "ledge", at: 0.5, size: 14, rot: 0, cover: 0 },
    ]);
    const [carrot] = remains.all;
    const link = document.body.appendChild(document.createElement("a"));
    expect(send("pointerdown", 402, 287, "mouse", link).defaultPrevented).toBe(
      false,
    );
    expect(carrot.mode).toBe("resting");
    send("pointerdown", 402, 287);
    send("pointermove", 452, 187);
    hand.step(1 / 60);
    expect(carrot.mode).toBe("held");
    expect(carrot.x).toBeCloseTo(450);
    send("pointerup", 452, 187);
    expect(carrot.mode).toBe("air");
  });

  it("leaves a tap on a link near a ball to the link", () => {
    const { snowballs } = current;
    snowballs.add({ x: 300, r: 6 });
    const link = document.body.appendChild(document.createElement("a"));
    const down = send("pointerdown", 415, 292, "touch", link);
    expect(down.defaultPrevented).toBe(false);
    expect(snowballs.balls[0].mode).toBe("resting");
  });

  it("blocks scrolling only for a touch on a ball, while asked to", () => {
    const { snowballs, hand } = current;
    snowballs.add({ x: 300, r: 15 });
    const touch = (clientX: number) => {
      const event = new Event("touchstart", { bubbles: true, cancelable: true });
      Object.assign(event, { touches: [{ clientX, clientY: 285 }] });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(touch(400)).toBe(false);
    hand.listenForTouch(true);
    expect(touch(400)).toBe(true);
    expect(touch(600)).toBe(false);
    hand.listenForTouch(false);
    expect(touch(400)).toBe(false);
  });

  it("selects no text while a press that began on the snow lasts", () => {
    current.snowballs.add({ x: 300, r: 13 });
    const presses = {
      "the ledge": [200, 292],
      "beside a ball": [423, 276],
      "the ground": [300, 595],
    };
    for (const [where, [x, y]] of Object.entries(presses)) {
      send("pointerdown", x, y);
      expect(root.dataset.snowRolling, where).toBe("");
      send("pointermove", x + 40, y - 60);
      expect(root.dataset.snowRolling, where).toBe("");
      send("pointerup", x + 40, y - 60);
      expect(root.dataset.snowRolling, where).toBeUndefined();
    }
  });

  it("still counts as on the snow in the hole the pointer has just dug", () => {
    const { world } = current;
    for (let x = 200; x <= 400; x += 10) world.ground.heap(x, 400, 20);
    const y = world.height - 20;
    expect(world.ground.heightAt(300)).toBeGreaterThan(24);
    send("pointermove", 300, y);
    expect(world.ground.heightAt(300)).toBeLessThan(17);
    send("pointerdown", 300, y);
    expect(root.dataset.snowRolling).toBe("");
  });

  it("counts a deep drift on the ledge that the pointer has just cut into", () => {
    const { world, snowballs } = current;
    world.ledge.bank = new SnowBank(600, () => 50);
    send("pointermove", 200, 255);
    send("pointermove", 203, 255);
    expect(world.ledge.bank.heightAt(103)).toBeLessThan(5);
    // Too far from any new ball for that to be what counts.
    for (const { r } of snowballs.balls) expect(r).toBeLessThan(8);
    send("pointerdown", 203, 255);
    expect(root.dataset.snowRolling).toBe("");
  });

  it("leaves text selectable from a press anywhere else", () => {
    for (const [x, y] of [
      [200, 200],
      [200, 330],
      [50, 295],
    ]) {
      send("pointerdown", x, y);
      expect(root.dataset.snowRolling).toBeUndefined();
      send("pointerup", x, y);
    }
  });

  it("stops listening and tidies up after itself", () => {
    const { hand, onPlay } = current;
    drag(200, 230, 296, "touch");
    expect(root.dataset.snowRolling).toBe("");
    hand.stop();
    expect(root.dataset.snowRolling).toBeUndefined();
    onPlay.mockClear();
    drag(300, 600, 296);
    expect(onPlay).not.toHaveBeenCalled();
  });
});
