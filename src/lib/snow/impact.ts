import { CELL } from "./bank";
import { Jolt, meeting } from "./jolt";
import type { Powder } from "./powder";
import type { Snowballs } from "./snowballs";
import { LEDGE_ROOM, random, type World } from "./world";

/** Scrolling this fast (px/s) makes the ledge hit the ground at full force. */
const FULL_IMPACT = 1600;
/** Further than this in one frame is a jump to elsewhere, not a scroll. */
const SCROLL_JUMP = 400;

/** The ledge and the ground running into each other. */
export function createImpact(
  world: World,
  snowballs: Snowballs,
  powder: Powder,
  wakeGround: () => void,
) {
  const { ledge } = world;
  let groundJolt = new Jolt(world.ground.heights.length);
  let ledgeJolt = new Jolt(0);
  /** How high the ledge was above the bottom of the screen last frame. */
  let ledgeWas: number | null = null;

  /**
   * Scrolling moves the ledge through the snow on the ground. Column by column,
   * wherever the two meet, the ground gives way, powder flies and whatever
   * stands on the ledge is tossed, as hard as the page is scrolled.
   */
  const step = (elapsed: number, dt: number) => {
    const before = ledgeWas;
    const after = world.height - ledge.y;
    ledgeWas = ledge.bank ? after : null;
    groundJolt.step(dt);
    ledgeJolt.step(dt);
    if (!ledge.bank || before === null || elapsed <= 0) return;
    if (after < -LEDGE_ROOM || after > world.height) return;
    if (Math.abs(after - before) > SCROLL_JUMP) return;
    const speed = Math.abs(after - before) / elapsed;
    // Rises fast at first, so an unhurried scroll is felt too.
    const force = Math.sqrt(Math.min(1, speed / FULL_IMPACT));
    const first = Math.max(0, Math.ceil(ledge.x / CELL));
    const last = Math.min(
      world.ground.heights.length - 1,
      Math.floor((ledge.x + ledge.bank.width) / CELL),
    );
    let met = false;
    for (let i = first; i <= last; i++) {
      const depth = world.ground.heights[i];
      // Snow makes way for the ledge while it is in there.
      if (after > 0 && after < depth) {
        groundJolt.hold(i, Math.min(8, Math.min(depth - after, after) * 0.7));
      }
      const x = i * CELL;
      const along = x - ledge.x;
      const way = meeting(before, after, depth, ledge.bank.heightAt(along));
      if (way === 0) continue;
      met = true;
      groundJolt.kick(i, way * (30 + 260 * force));
      ledgeJolt.kick(Math.round(along / CELL), way * (20 + 190 * force));
      if (Math.random() < 0.7 * force) powder.spray(x, world.height - depth, force);
      if (Math.random() < 0.025 * force) {
        world.ground.dent(x, random(12, 28), 0.45 * force);
      }
      for (const ball of snowballs.balls) {
        if (ball.mode !== "ledge" || ball.below) continue;
        if (Math.abs(ball.x - along) > CELL / 2) continue;
        snowballs.toss(ball, force);
      }
    }
    if (met) wakeGround();
  };

  return {
    get ground() {
      return groundJolt;
    },
    get ledge() {
      return ledgeJolt;
    },
    /** Starts over, for a ground or a ledge that has just been laid out. */
    resetGround: () => {
      groundJolt = new Jolt(world.ground.heights.length);
      ledgeWas = null;
    },
    resetLedge: () => {
      ledgeJolt = new Jolt(ledge.bank?.heights.length ?? 0);
      ledgeWas = null;
    },
    step,
  };
}
