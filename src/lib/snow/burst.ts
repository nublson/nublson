import type { Powder } from "./powder";
import { heft } from "./weight";
import {
  areaOf,
  clamp,
  GRAVITY,
  isBuried,
  overLedge,
  random,
  shelfOf,
  type Place,
  type World,
} from "./world";

/** Share of a ball's snow that stays where it bursts; the rest is powder. */
const LEFT = 0.6;
/** Share of that snow driven into the spot it hit; the rest flies off. */
const DRIVEN_IN = 0.4;
/** Share of its speed a ball keeps while it drives into the snow. */
const crushing = (r: number) => 0.55 - 0.2 * heft(r);
/** A chunk that comes down faster than this (px/s) bounces, once. */
const BOUNCES_AT = 130;

/** A ball that hit too hard, as it comes in. */
interface Falling {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  seed: number;
}

/** What is left of a ball driving into the snow, measured from its shelf. */
export interface Core {
  place: Place;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  seed: number;
  /** How far it has sunk, and has to sink to be gone. */
  sunk: number;
  depth: number;
  /** Snow it still has to leave, in px². */
  area: number;
  chunks: Chunk[];
}

/**
 * A lump of a broken ball. In the air it is in viewport coordinates; once it
 * lies in the snow it is measured from its shelf, like a ball.
 */
export interface Chunk {
  mode: "air" | "lying";
  place: Place;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  spin: number;
  seed: number;
  /** Snow it leaves where it lands, in px². */
  area: number;
  bounced: boolean;
  /** Seconds it has been lying there; it crumbles into the snow meanwhile. */
  age: number;
  /** It breaks off once the ball has sunk this far. */
  breaksAt: number;
}

/** Bigger balls break into more pieces. */
export const chunksIn = (r: number) => Math.round(3 + r * 0.3);

/** Big lumps hold together for longer than crumbs. */
export const crumbleSeconds = (r: number) => 0.14 + r * 0.06;

const smooth = (t: number) => t * t * (3 - 2 * t);

export type Bursts = ReturnType<typeof createBursts>;

/** Snowballs that hit something too hard, and the chunks they fly apart in. */
export function createBursts(
  world: World,
  powder: Powder,
  wakeGround: () => void,
) {
  const { ledge } = world;
  let cores: Core[] = [];
  let chunks: Chunk[] = [];

  /** The top of the snow, measured from the shelf it lies on. */
  const surfaceAt = (place: Place, x: number) =>
    -(shelfOf(world, place).bank?.heightAt(x) ?? 0);

  /** The lumps a ball will break into, placed from its own middle. */
  const breakUp = (ball: Falling, area: number): Chunk[] => {
    const count = chunksIn(ball.r);
    // More mass behind it throws them further.
    const kick = ball.vy * (0.75 + 0.35 * heft(ball.r));
    const lumps = Array.from({ length: count }, (_, i): Chunk => {
      // Spread evenly around the ball, so no side is left out.
      const angle = ((i + random(0.2, 0.8)) / count) * Math.PI * 2;
      const out = random(0.35, 0.75);
      const x = Math.cos(angle) * out;
      const y = Math.sin(angle) * out;
      const r = Math.max(1.6, ball.r * random(0.12, 0.36));
      // Crumbs are flung; a heavy lump barely leaves the snow.
      const light = 1 - 0.65 * clamp(r / 10, 0, 1);
      return {
        mode: "air",
        place: "ledge",
        x: x * ball.r,
        y: y * ball.r,
        vx: ball.vx * 0.5 + x * kick * random(0.4, 0.8) * light,
        vy: -kick * random(0.12, 0.38) * light,
        r,
        rot: random(0, 6),
        spin: random(-9, 9) * light,
        seed: Math.floor(random(1, 1e6)),
        area: 0,
        bounced: false,
        age: 0,
        // From the bottom up, the sides well before the ball is gone.
        breaksAt: (1 - y) * ball.r * 0.6,
      };
    });
    const total = lumps.reduce((sum, { r }) => sum + r * r, 0);
    for (const lump of lumps) lump.area = (area * lump.r * lump.r) / total;
    return lumps;
  };

  /** A spray as wide as the ball, thicker for a heavier one. */
  const splash = (ball: Falling) => {
    const weight = heft(ball.r);
    for (const side of [-0.6, 0, 0.6]) {
      powder.puff(
        ball.x + side * ball.r,
        ball.y + ball.r * 0.7,
        Math.round(3 + 6 * weight),
        ball.vx + side * ball.vy * 0.5,
        0.6 + 0.6 * weight,
      );
    }
  };

  /** Drives into the snow, breaking up from the bottom as it goes in. */
  const intoSnow = (ball: Falling, place: Place) => {
    const shelf = shelfOf(world, place);
    const area = areaOf(ball.r) * LEFT;
    const x = ball.x - shelf.x;
    // A fast one may be well past the edge before it is noticed.
    const y = Math.min(ball.y - shelf.y, surfaceAt(place, x) - ball.r * 0.6);
    // Until its top is under the edge it hit, or the snow that hides it.
    const floor = place === "ground" ? surfaceAt(place, x) : 0;
    splash({ ...ball, y: y + shelf.y });
    cores.push({
      ...ball,
      place,
      x,
      y,
      sunk: 0,
      depth: Math.max(1, floor + ball.r - y),
      area: area * DRIVEN_IN,
      chunks: breakUp(ball, area * (1 - DRIVEN_IN)),
    });
    wakeGround();
  };

  /** Bursts against something in mid-air: every piece flies at once. */
  const inAir = (ball: Falling) => {
    splash(ball);
    for (const chunk of breakUp(ball, areaOf(ball.r) * LEFT)) {
      chunk.x += ball.x;
      chunk.y += ball.y;
      chunks.push(chunk);
    }
    wakeGround();
  };

  const stepCore = (core: Core, dt: number) => {
    const shelf = shelfOf(world, core.place);
    // The snow packs under it, so it goes in slower and slower.
    const speed = core.vy * crushing(core.r) * (1 - 0.6 * (core.sunk / core.depth));
    const by = Math.min(core.depth - core.sunk, speed * dt);
    core.y += by;
    core.sunk += by;
    core.x += core.vx * 0.35 * dt;
    core.rot += ((core.vx * 0.35) / core.r) * dt;
    const share = by / core.depth;
    shelf.bank?.heap(core.x, core.area * share, Math.max(12, core.r * 2));
    core.chunks = core.chunks.filter((chunk) => {
      if (core.sunk < chunk.breaksAt && core.sunk < core.depth) return true;
      // Thrown off the surface, never out from under it.
      const surface = surfaceAt(core.place, core.x) - chunk.r * 0.6;
      chunk.x += core.x + shelf.x;
      chunk.y = Math.min(chunk.y + core.y, surface) + shelf.y;
      chunks.push(chunk);
      return false;
    });
  };

  const land = (chunk: Chunk, place: Place, surface: number) => {
    if (!chunk.bounced && chunk.vy > BOUNCES_AT && chunk.r > 2.5) {
      chunk.bounced = true;
      chunk.y = surface - chunk.r * 0.6;
      chunk.vy *= -0.22;
      chunk.vx *= 0.6;
      chunk.spin *= 0.7;
      powder.puff(chunk.x, surface, 1 + Math.round(chunk.r / 4), chunk.vx, 0.35);
      return;
    }
    const shelf = shelfOf(world, place);
    chunk.mode = "lying";
    chunk.place = place;
    chunk.x -= shelf.x;
    chunk.y = surface - shelf.y - chunk.r * 0.5;
  };

  const stepFlying = (chunk: Chunk, dt: number) => {
    const wasAbove = chunk.y <= ledge.y;
    chunk.vy += GRAVITY * dt;
    chunk.x += chunk.vx * dt;
    chunk.y += chunk.vy * dt;
    chunk.rot += chunk.spin * dt;
    if (chunk.vy <= 0) return;
    const bottom = chunk.y + chunk.r * 0.6;
    if (wasAbove && overLedge(world, chunk.x) && !isBuried(world, chunk.x)) {
      const surface = ledge.y - (ledge.bank?.heightAt(chunk.x - ledge.x) ?? 0);
      if (bottom >= surface) land(chunk, "ledge", surface);
      return;
    }
    const surface = world.height - world.ground.heightAt(chunk.x);
    if (bottom >= surface) land(chunk, "ground", surface);
  };

  const stepLying = (chunk: Chunk, dt: number) => {
    const { bank } = shelfOf(world, chunk.place);
    const seconds = crumbleSeconds(chunk.r);
    const before = smooth(clamp(chunk.age / seconds, 0, 1));
    chunk.age += dt;
    const after = smooth(clamp(chunk.age / seconds, 0, 1));
    // Slides to a stop, turning as it goes.
    chunk.vx *= Math.exp(-dt * 9);
    chunk.x += chunk.vx * dt;
    chunk.rot += (chunk.vx / chunk.r) * dt;
    // The snow it gives closes over it.
    chunk.y += (after - before) * chunk.r * 1.6;
    bank?.heap(chunk.x, chunk.area * (after - before), Math.max(8, chunk.r * 2.2));
    if (chunk.place !== "ledge" || !bank) return;
    if (chunk.x >= 0 && chunk.x <= bank.width) return;
    // Slid off the end: it falls, with the snow it has left.
    chunk.mode = "air";
    chunk.x += ledge.x;
    chunk.y += ledge.y;
    chunk.area *= 1 - after;
    chunk.age = 0;
  };

  const step = (dt: number) => {
    if (cores.length === 0 && chunks.length === 0) return;
    wakeGround();
    for (const core of cores) stepCore(core, dt);
    cores = cores.filter(({ sunk, depth }) => sunk < depth);
    for (const chunk of chunks) {
      if (chunk.mode === "air") stepFlying(chunk, dt);
      else stepLying(chunk, dt);
    }
    chunks = chunks.filter(({ mode, x, r, age }) =>
      mode === "air"
        ? x > -20 && x < world.width + 20
        : age < crumbleSeconds(r),
    );
  };

  return {
    get cores(): readonly Core[] {
      return cores;
    },
    get chunks(): readonly Chunk[] {
      return chunks;
    },
    get active() {
      return cores.length > 0 || chunks.length > 0;
    },
    /** For a ledge that is gone or laid out anew. */
    clear: () => {
      cores = cores.filter(({ place }) => place === "ground");
      chunks = chunks.filter(
        ({ mode, place }) => mode === "air" || place === "ground",
      );
    },
    inAir,
    intoSnow,
    step,
  };
}
