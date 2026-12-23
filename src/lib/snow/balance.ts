/**
 * How one snowball balances on another. The upper ball is an inverted
 * pendulum on the lower one: gravity tips it over, and the patch of packed
 * snow where they touch holds it back. The patch is only as wide as the
 * smaller ball allows, so a big ball on a small one can't be held.
 */
export interface Lean {
  /** Radians from upright; positive leans right. */
  angle: number;
  /** Radians per second. */
  spin: number;
  /** Where it comes to rest: a crooked landing stays a little crooked. */
  rest: number;
}

export type Balance = "steady" | "teetering" | "falling";

/** Up to this many times wider than the ball below, the snow can hold it. */
export const HOLDS_UP_TO = 1.3;
/** From this many times the weight below, the lower ball is crushed. */
const CRUSH_WEIGHT = 2.9;
/** A knock (rad/s) that makes a well-stacked ball sway but never fall. */
export const SAFE_SWAY = 2.4;
/** Past this lean the upper ball has rolled off. */
export const ROLLS_OFF_AT = 1.15;

const STIFFNESS = 90;
const DAMPING = 5;
const FALL = 60;

/** The lean past which nothing holds the ball any more. */
function tippingPoint(upper: number, lower: number): number {
  return 0.5 * Math.min(1.15, Math.max(0.6, lower / upper));
}

export function balanceOf(lean: Lean, upper: number, lower: number): Balance {
  if (Math.abs(lean.angle) > tippingPoint(upper, lower)) return "falling";
  return upper / lower > HOLDS_UP_TO ? "teetering" : "steady";
}

/** 0 to 1: how scared a snowman should look about the way its head sits. */
export function alarmOf(lean: Lean, upper: number, lower: number): number {
  const balance = balanceOf(lean, upper, lower);
  if (balance === "falling") return 1;
  const swaying =
    (Math.abs(lean.spin) - 0.5) / 2 +
    (Math.abs(lean.angle - lean.rest) - 0.08) / 0.3;
  const leastWorry = balance === "teetering" ? 0.6 : 0;
  return Math.min(1, Math.max(leastWorry, swaying));
}

/** A ball that lands `angle` off centre, still moving sideways at `spin`. */
export function land(angle: number, spin: number): Lean {
  // Nothing lands dead centre: the smallest error is what tips a top-heavy pair.
  const nudge = angle < 0 ? -0.04 : 0.04;
  return {
    angle: Math.abs(angle) < 0.04 ? nudge : angle,
    spin,
    rest: angle * 0.25,
  };
}

/** `load` is the lean of whatever stands on the upper ball, pulling it along. */
export function stepLean(
  lean: Lean,
  upper: number,
  lower: number,
  load: number,
  dt: number,
) {
  let pull: number;
  if (balanceOf(lean, upper, lower) === "falling") {
    pull = FALL * Math.sin(lean.angle);
  } else {
    // Positive while the contact patch wins over gravity, negative once not.
    const grip = Math.min(1.6, (lower / upper) ** 2) * HOLDS_UP_TO ** 2 - 1;
    const from = grip > 0 ? lean.rest : 0;
    pull = -STIFFNESS * grip * (lean.angle - from) - DAMPING * lean.spin;
    pull += 12 * load;
  }
  lean.spin += pull * dt;
  lean.angle += lean.spin * dt;
}

/** Whether a ball gives way under the balls (radii) standing on it. */
export function isCrushed(lower: number, above: number[]): boolean {
  const weight = above.reduce((sum, r) => sum + r * r, 0);
  return weight > lower * lower * CRUSH_WEIGHT;
}
