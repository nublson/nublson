/** Something moving through the air: a hand, or a thrown ball. */
export interface Gust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How far away it still stirs the snow, in px. */
  reach: number;
}

interface Stirred {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** Slower than this (px/s) the air closes gently and nothing swirls. */
export const STIRS_FROM = 220;
/** Snow weighs nothing, but it never flies off as fast as what pushed it. */
const FASTEST = 240;

/** Drags a flake along with a gust and curls it round behind. */
export function stir(flake: Stirred, gust: Gust, dt: number) {
  const speed = Math.hypot(gust.vx, gust.vy);
  if (speed < STIRS_FROM) return;
  const dx = flake.x - gust.x;
  const dy = flake.y - gust.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= gust.reach) return;
  const near = (1 - distance / gust.reach) ** 2;
  const push = Math.min(FASTEST, speed * 0.4);
  const alongX = gust.vx / speed;
  const alongY = gust.vy / speed;
  // Out to the side it is on: above goes up and over, below goes under.
  const side = Math.sign(alongX * dy - alongY * dx) || 1;
  const catching = 1 - Math.exp(-dt * 60 * near);
  flake.vx += (push * (alongX - alongY * side * 0.8) - flake.vx) * catching;
  flake.vy += (push * (alongY + alongX * side * 0.8) - flake.vy) * catching;
}
