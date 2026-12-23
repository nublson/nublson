/** 0 for the smallest snowball, 1 for one as heavy as they feel. */
export function heft(r: number): number {
  return Math.min(1, Math.max(0, (r - 6) / 18));
}

/** Share of the hand's speed a thrown ball keeps: heavy ones fly less far. */
export const throwShare = (r: number) => 1 - 0.45 * heft(r);

/** How quickly the snow slows a rolling ball; momentum carries heavy ones on. */
export const rollingDrag = (r: number) => 3.4 - 2 * heft(r);

/** 0 to 1: how hard a ball comes down, from its size and its speed (px/s). */
export function thump(r: number, speed: number): number {
  return Math.min(1, Math.max(0, speed / 600)) * (0.25 + 0.75 * heft(r));
}
