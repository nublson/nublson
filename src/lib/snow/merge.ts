/**
 * How much snow a column of the ledge hands over to the ground as the ledge
 * goes down into it. `before` and `after` are the ledge's heights above the
 * floor, `ground` and `carried` how deep the snow is on either.
 */
export function handedOver(
  before: number,
  after: number,
  ground: number,
  carried: number,
  /** It has been clear of the ground, rather than still on its way out. */
  surfaced: boolean,
): number {
  if (after > ground || after > before) return 0;
  if (surfaced) return carried;
  // It never got out: only what sticks out of the ground is left behind.
  if (after === before) return 0;
  return Math.min(carried, Math.max(0, before + carried - ground));
}

/**
 * How long (in seconds) a cleared ledge stays bare at `x`. Uneven, so the snow
 * comes back in patches that grow together rather than as one thin line.
 */
export function bareFor(x: number, phase: number): number {
  const wave = Math.sin(x / 47 + phase) + 0.6 * Math.sin(x / 19 + phase * 2);
  return 8 + 3 * wave;
}

/** How many balls of a stack break, from the bottom up, for a force of 0 to 1. */
export function breaking(force: number, count: number): number {
  if (force < 0.5) return 0;
  if (force < 0.72) return Math.min(1, count);
  if (force < 0.88) return Math.min(2, count);
  return count;
}
