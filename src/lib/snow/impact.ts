import { CELL } from "./bank";
import { Jolt, meeting } from "./jolt";
import { bareFor, handedOver } from "./merge";
import type { Powder } from "./powder";
import type { Remains } from "./remains";
import type { Snowballs } from "./snowballs";
import { clamp, LEDGE_ROOM, random, type World } from "./world";

/** Scrolling this fast (px/s) makes the ledge hit the ground at full force. */
const FULL_IMPACT = 1600;
/** Further than this in one frame is a jump to elsewhere, not a scroll. */
const SCROLL_JUMP = 400;
/** From this far apart (px), the ground starts to reach for the ledge. */
const REACH = 18;
/** Share of the ledge's snow that stays standing; the rest packs down. */
const STANDING = 0.6;

/** The ledge and the ground running into each other, and becoming one. */
export function createImpact(
  world: World,
  snowballs: Snowballs,
  powder: Powder,
  remains: Remains,
  wakeGround: () => void,
) {
  const { ledge } = world;
  let groundJolt = new Jolt(world.ground.heights.length);
  let ledgeJolt = new Jolt(0);
  /** How high the ledge was above the bottom of the screen last frame. */
  let ledgeWas: number | null = null;
  let heightWas = 0;
  let speed = 0;
  /** The ledge is, or was until it went down, clear of the ground. */
  let surfaced = false;
  const phase = random(0, 6);

  /**
   * Scrolling moves the ledge through the snow on the ground. On its way down
   * its snow joins the ground's, column by column, and it is left bare. A
   * ledge on its way up brings whatever has snowed on it since.
   */
  const step = (elapsed: number, dt: number) => {
    const before = ledgeWas;
    const after = world.height - ledge.y;
    ledgeWas = ledge.bank ? after : null;
    groundJolt.step(dt);
    ledgeJolt.step(dt);
    // A toolbar that slides away moves the ground at once: that's no blow.
    const resized = world.height !== heightWas;
    heightWas = world.height;
    if (!ledge.bank || before === null || elapsed <= 0) return;
    const moved = resized ? 0 : Math.abs(after - before) / elapsed;
    // Evened out, as browsers don't move a scroll equally far every frame.
    speed += (moved - speed) * 0.6;
    // Out of view, and not just flung past the ground in a single frame.
    if (Math.max(before, after) < -LEDGE_ROOM) return;
    if (Math.min(before, after) > world.height) return;
    if (Math.abs(after - before) > SCROLL_JUMP) return;
    // Rises fast at first, so an unhurried scroll is felt too.
    const force = Math.sqrt(Math.min(1, speed / FULL_IMPACT));
    const { heights } = world.ground;

    // First what stands on it, while the snow around it still lies there.
    for (const ball of [...snowballs.balls]) {
      if (ball.mode !== "resting" || ball.place !== "ledge" || ball.below) {
        continue;
      }
      const depth = world.ground.heightAt(ball.x + ledge.x);
      if (handedOver(before, after, depth, ball.r * 2, surfaced) > 0) {
        snowballs.moveToGround(ball, force);
      }
    }
    if (surfaced && after <= before) remains.toGround(force);

    let met = false;
    let above = 0;
    let under = 0;
    for (const [column, carried] of ledge.bank.heights.entries()) {
      const along = Math.min(column * CELL, ledge.bank.width);
      const i = Math.round((ledge.x + along) / CELL);
      if (i < 0 || i >= heights.length) continue;
      const x = i * CELL;
      const depth = heights[i];
      // A bare ledge slips through; a laden one hits with all its snow.
      const weight = clamp(carried / 8, 0.15, 1);
      const gap = after - depth;
      if (gap > 0) {
        above++;
      } else {
        under++;
        // Nothing falls on it down there.
        ledge.bank.keepBare(column, bareFor(along, phase));
      }

      if (gap > 0 && gap < REACH && carried > 1 && depth > 1) {
        // About to touch: the two reach for each other.
        groundJolt.hold(i, Math.min(gap, 9) * (1 - gap / REACH));
      } else if (gap <= 0 && after > 0 && carried > 1) {
        // Snow makes way for the ledge while it is in there.
        groundJolt.hold(i, Math.min(8, Math.min(-gap, after) * 0.7));
      }

      const way = meeting(before, after, depth, carried);
      if (way !== 0) {
        met = true;
        groundJolt.kick(i, way * (30 + 260 * force) * weight);
        ledgeJolt.kick(column, way * (20 + 190 * force) * weight);
        if (Math.random() < 0.7 * force * weight) {
          powder.spray(x, world.height - depth, force);
        }
        if (Math.random() < 0.025 * force * weight) {
          world.ground.dent(x, random(12, 28), 0.45 * force);
        }
        if (way > 0 && weight > 0.5) tossAt(x, force);
      }

      const amount = handedOver(before, after, depth, carried, surfaced);
      if (amount <= 0) continue;
      ledge.bank.take(column, amount);
      ledge.bank.keepBare(column, bareFor(along, phase));
      // It starts out exactly as high as it stood on the ledge, then sinks in.
      const stays = amount * STANDING * (1 - 0.4 * force);
      world.ground.give(i, stays);
      if (amount > 0.5) {
        groundJolt.shift(i, amount - stays);
        met = true;
      }
    }
    if (under === 0) surfaced = true;
    else if (above === 0) surfaced = false;
    if (met || (under > 0 && moved > 0)) wakeGround();
    else if (moved > 0 && after < Math.max(...heights) + 60) wakeGround();
  };

  /** What stands on either of them there hops. */
  const tossAt = (x: number, force: number) => {
    for (const ball of snowballs.balls) {
      if (ball.mode !== "resting" || ball.below) continue;
      if (Math.abs(snowballs.onScreen(ball).x - x) > CELL / 2) continue;
      snowballs.toss(ball, force);
    }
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
      surfaced = false;
      ledgeJolt = new Jolt(ledge.bank?.heights.length ?? 0);
      ledgeWas = null;
    },
    step,
  };
}
