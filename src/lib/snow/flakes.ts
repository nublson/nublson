import { stir, type Gust } from "./gust";
import type { Ball } from "./snowballs";
import { clamp, overLedge, random, shelfOf, type World } from "./world";

export interface Flake {
  x: number;
  y: number;
  r: number;
  /** From being stirred up; it dies down by itself. */
  vx: number;
  vy: number;
  speed: number;
  sway: number;
  phase: number;
  alpha: number;
  /** Drifted in under the ledge from the side, so it may be there. */
  driftedIn: boolean;
}

/** The falling snow. */
export function createFlakes(world: World) {
  const { ledge } = world;
  let flakes: Flake[] = [];
  /** Some flakes are swirling. */
  let gusting = false;

  const makeFlake = (y: number): Flake => {
    const size = Math.random();
    return {
      x: random(0, world.width),
      y,
      r: 0.7 + size * 0.9,
      vx: 0,
      vy: 0,
      speed: 16 + size * 26 + random(0, 8),
      sway: random(3, 10),
      phase: random(0, 6),
      alpha: 0.3 + size * 0.5,
      driftedIn: false,
    };
  };

  /** Fills the sky afresh, for a screen of another width. */
  const reset = () => {
    const count = Math.round(clamp((world.width * world.height) / 9000, 30, 150));
    flakes = Array.from({ length: count }, () => makeFlake(random(0, world.height)));
  };

  /**
   * The ledge is solid: snow from above lands on it, and the section under it
   * stays dry except for flakes the wind carries in from the sides.
   */
  const isInside = (ball: Ball, flake: Flake) => {
    const shelf = shelfOf(world, ball.place);
    const dx = ball.x + shelf.x - flake.x;
    return Math.hypot(dx, ball.y + shelf.y - flake.y) < ball.r;
  };

  const stepFlake = (
    flake: Flake,
    wind: number,
    gusts: Gust[],
    balls: readonly Ball[],
    dt: number,
  ) => {
    const wasBeside = !overLedge(world, flake.x);
    flake.phase += dt * 0.7;
    for (const gust of gusts) stir(flake, gust, dt);
    if (flake.vx !== 0 || flake.vy !== 0) {
      const calmer = Math.exp(-dt * 2);
      flake.vx *= calmer;
      flake.vy *= calmer;
      if (Math.hypot(flake.vx, flake.vy) < 6) flake.vx = flake.vy = 0;
      else gusting = true;
    }
    flake.x += (wind + Math.cos(flake.phase) * flake.sway + flake.vx) * dt;
    flake.y += (flake.speed + flake.vy) * dt;
    if (flake.x < -6) flake.x += world.width + 12;
    else if (flake.x > world.width + 6) flake.x -= world.width + 12;
    if (flake.y > world.height + 4) {
      Object.assign(flake, makeFlake(-4));
      return;
    }

    // It lands on a snowball that is in the way.
    const hit = balls.find(
      (ball) =>
        ball.mode === "resting" &&
        isInside(ball, flake),
    );
    if (hit) {
      hit.cap = Math.min(1, hit.cap + 0.05);
      Object.assign(flake, makeFlake(-random(4, world.height * 0.6)));
      return;
    }

    const under =
      overLedge(world, flake.x) && flake.y > ledge.y - 1 && flake.y < ledge.bottom;
    if (!under) {
      flake.driftedIn = false;
    } else if (wasBeside) {
      flake.driftedIn = true;
    } else if (!flake.driftedIn) {
      if (flake.y < ledge.y + 6) ledge.bank?.heap(flake.x - ledge.x, flake.r * 4);
      // Spread out, so scrolling the section past doesn't bring a flurry.
      Object.assign(flake, makeFlake(-random(4, world.height * 0.6)));
    }
  };

  const step = (
    seconds: number,
    gusts: Gust[],
    balls: readonly Ball[],
    dt: number,
  ) => {
    // A slow breeze that keeps changing its mind.
    const wind = Math.sin(seconds / 11) * 13 + Math.sin(seconds / 4.3) * 5;
    gusting = false;
    for (const flake of flakes) stepFlake(flake, wind, gusts, balls, dt);
  };

  return {
    get all() {
      return flakes;
    },
    get gusting() {
      return gusting;
    },
    reset,
    step,
  };
}
