import {
  alarmOf,
  balanceOf,
  isCrushed,
  land,
  ROLLS_OFF_AT,
  SAFE_SWAY,
  stepLean,
  type Lean,
} from "./balance";
import type { SnowBank } from "./bank";
import type { Powder } from "./powder";
import type { RestingBall } from "./scene";
import { breaking } from "./merge";
import { Slump } from "./slump";
import { heft, rollingDrag, thump } from "./weight";
import {
  areaOf,
  clamp,
  GRAVITY,
  isBuried,
  random,
  shelfOf,
  type Place,
  type Wake,
  type World,
} from "./world";

const MAX_BALL = 30;
export const MIN_BALL = 5;
/** Share of swept snow that sticks to a ball; the rest is powder. */
export const PACKING = 0.45;
/** Landing faster than this (px/s) shatters a ball into a mound. */
const SHATTER_SPEED = 620;
/** Two balls already make a snowman; one more than this brings it down. */
const TALLEST = 3;
/** Distance between stacked centres, as a share of both radii: snow packs. */
const SEATED = 0.82;
/** Most snow (px² per px rolled) a ball picks up from a deep drift. */
export const PICK_UP = 14;
export const SCARF_SECONDS = 20;
/** How long it snows on a ball that is left alone before it wears a full cap. */
export const CAP_SECONDS = 50;
/** A hard landing is felt this far along the ledge. */
const THUMP_REACH = 170;

/**
 * At rest, x and y are measured from the top-left corner of the ledge, so a
 * ball scrolls with the page, or from the bottom-left corner of the window for
 * one on the ground. In the air or in the hand they are viewport coordinates.
 */
export interface Ball {
  mode: "resting" | "air" | "held";
  /** What it rests on. */
  place: Place;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  seed: number;
  below: Ball | null;
  lean: Lean;
  /** Distance to the centre of the ball below, easing in as the snow packs. */
  gap: number;
  /** Seconds as the head of a snowman; drives the scarf and face popping in. */
  headFor: number;
  /** 0 to 1: how scared the snowman whose head this is looks. */
  alarm: number;
  /** Where its arms are in their waving. */
  flail: number;
  /** 0 to 1: the fresh snow lying on top. */
  cap: number;
  /** Tossed this high off the ledge, and how fast it is going up. */
  hop: number;
  hopSpeed: number;
}

/** What a snowman leaves behind. */
export interface FallenScarf {
  place: Place;
  x: number;
  y: number;
  vy: number;
  r: number;
  tilt: number;
  age: number;
}

/** Balls coming down in a heap. */
export interface Heap {
  slump: Slump;
  place: Place;
  /** How deep the snow was where it came down. */
  base: number;
}

const upright = (): Lean => ({ angle: 0, spin: 0, rest: 0 });

/** A ball resting on the ledge, with nothing going on. */
const makeBall = (ball: Pick<Ball, "x" | "r"> & Partial<Ball>): Ball => ({
  mode: "resting",
  place: "ledge",
  y: -ball.r,
  vx: 0,
  vy: 0,
  rot: 0,
  seed: Math.floor(random(1, 1e6)),
  below: null,
  lean: upright(),
  gap: 0,
  headFor: 0,
  alarm: 0,
  flail: 0,
  cap: 0,
  hop: 0,
  hopSpeed: 0,
  ...ball,
});

export type Snowballs = ReturnType<typeof createSnowballs>;

/** The balls, the snowmen they make, and what is left when those come down. */
export function createSnowballs(
  world: World,
  powder: Powder,
  wake: Wake,
  wakeGround: () => void,
) {
  const { ledge } = world;
  let balls: Ball[] = [];
  let heaps: Heap[] = [];
  let scarf: FallenScarf | null = null;

  const above = (ball: Ball) => balls.find((other) => other.below === ball);

  const stackSize = (ball: Ball) => {
    let base = ball;
    while (base.below) base = base.below;
    let size = 1;
    for (let next = above(base); next; next = above(next)) size++;
    return size;
  };

  /** What stands on the ledge, each ball after the one it stands on. */
  const restingBalls = (): RestingBall[] => {
    const order = balls.filter((ball) => ball.mode === "resting" && !ball.below);
    for (const ball of order) {
      // Grows as it goes: whatever stands on this one is looked at later.
      const upper = above(ball);
      if (upper) order.push(upper);
    }
    // What was carried down to the ground goes back to the ledge it came from.
    return order.map(({ x, place, r, rot, seed, cap, below, lean }) => ({
      at: clamp((place === "ledge" ? x : x - ledge.x) / ledge.width, 0, 1),
      r,
      rot,
      seed,
      cap,
      on: below ? order.indexOf(below) : -1,
      angle: lean.angle,
      rest: lean.rest,
    }));
  };

  const setOut = (resting: RestingBall[], extraCap = 0) => {
    const placed: Ball[] = [];
    for (const [i, ball] of resting.entries()) {
      const { at, r, rot, seed, cap, on, angle, rest } = ball;
      const below = on < 0 ? null : placed[on];
      const isTop = !resting.some((other) => other.on === i);
      placed.push(
        makeBall({
          x: at * ledge.width,
          r,
          rot,
          seed,
          below,
          lean: { angle, spin: 0, rest },
          gap: below ? (r + below.r) * SEATED : 0,
          // Already dressed: it has been standing here all along.
          headFor: below && isTop ? 1 : 0,
          cap: Math.min(1, cap + extraCap),
        }),
      );
    }
    balls.push(...placed);
    wake();
  };

  const toAir = (ball: Ball) => {
    if (ball.mode === "resting") {
      const shelf = shelfOf(world, ball.place);
      ball.x += shelf.x;
      ball.y += shelf.y;
    }
    ball.mode = "air";
    ball.below = null;
    ball.lean = upright();
    ball.headFor = 0;
    ball.alarm = 0;
    ball.hop = 0;
    ball.hopSpeed = 0;
  };

  const dropAbove = (ball: Ball) => {
    for (let next = above(ball); next; ) {
      const following = above(next);
      toAir(next);
      next.vx = random(-20, 20);
      next.vy = 0;
      next = following;
    }
  };

  const remove = (ball: Ball) => {
    balls = balls.filter((other) => other !== ball);
  };

  /** Up in a hop, light balls higher; a snowman sways but keeps its head. */
  const toss = (ball: Ball, force: number) => {
    if (ball.hop > 0) return;
    ball.hopSpeed = (60 + 270 * force) * (1 - 0.35 * heft(ball.r));
    for (let next = above(ball); next; next = above(next)) {
      const way = Math.random() < 0.5 ? -1 : 1;
      next.lean.spin = way * SAFE_SWAY * force;
    }
  };

  /** Breaks balls up, lowest first, into a heap where the lowest one stood. */
  const crumble = (falling: Ball[], share: number, place: Place) => {
    let area = 0;
    for (const ball of falling) {
      area += areaOf(ball.r) * share;
      remove(ball);
    }
    const slump = new Slump(falling, area);
    const base = place === "ground" ? world.ground.heightAt(slump.x) : 0;
    for (const piece of falling) piece.y += base;
    heaps.push({ slump, place, base });
    wakeGround();
  };

  const shatterOnLedge = (ball: Ball) => {
    powder.puff(ball.x, ledge.y - 6, 14);
    ball.x -= ledge.x;
    ball.y = -ball.r;
    crumble([ball], 0.6, "ledge");
  };

  /** A snowman that loses its head loses its scarf. */
  const dropScarf = (head: Ball) => {
    if (head.headFor < 0.25) return;
    scarf = {
      place: head.place,
      x: head.x,
      y: head.y + head.r * 0.8,
      vy: -120,
      r: head.r,
      tilt: random(-0.2, 0.2),
      age: 0,
    };
  };

  /** One ball too many: the whole snowman comes down in a heap. */
  const collapse = (top: Ball, extra: Ball) => {
    dropScarf(top);
    const shelf = shelfOf(world, top.place);
    extra.x -= shelf.x;
    extra.y -= shelf.y;
    const column = [extra];
    for (let ball: Ball | null = top; ball; ball = ball.below) {
      column.unshift(ball);
    }
    for (const ball of column) {
      powder.puff(shelf.x + ball.x, shelf.y + ball.y, 9, 0, 1.2);
    }
    crumble(column, 0.7, top.place);
  };

  /** Comes to rest on another ball; `stepStacked` decides whether it stays. */
  const seat = (
    ball: Ball,
    other: Ball,
    x: number,
    y: number,
    angle: number,
    distance: number,
  ) => {
    const sideways = (ball.vx * Math.cos(angle)) / distance;
    ball.mode = "resting";
    ball.place = other.place;
    ball.below = other;
    ball.x = x;
    ball.y = y;
    ball.lean = land(angle, clamp(sideways, -6, 6));
    ball.gap = distance;
    ball.vx = 0;
    ball.vy = 0;
    other.vx = 0;
    // The one below feels the landing too.
    if (other.below) other.lean.spin += angle * 1.5;
    const shelf = shelfOf(world, other.place);
    powder.puff(shelf.x + other.x, shelf.y + other.y - other.r, 4, 0, 0.5);
    giveWay(other);
  };

  /** Crushes the lowest ball that can't carry what now stands on it. */
  const giveWay = (top: Ball) => {
    const column: Ball[] = [];
    for (let ball: Ball | null = top; ball; ball = ball.below) {
      column.unshift(ball);
    }
    for (const ball of column) {
      const load: number[] = [];
      for (let next = above(ball); next; next = above(next)) load.push(next.r);
      if (!isCrushed(ball.r, load)) continue;
      const shelf = shelfOf(world, ball.place);
      dropAbove(ball);
      powder.puff(shelf.x + ball.x, shelf.y + ball.y, 18, 0, 1.2);
      crumble([ball], 0.7, ball.place);
      return;
    }
  };

  /** Thrown down too hard: it bursts, and what it hit gets a knock. */
  const burstOnStack = (ball: Ball, other: Ball) => {
    powder.puff(ball.x, ball.y, 18, ball.vx, 1.2);
    shelfOf(world, other.place).bank?.heap(other.x, areaOf(ball.r) * 0.4);
    if (other.below) other.lean.spin += clamp(ball.vx * 0.01, -6, 6);
    remove(ball);
  };

  const stepStacked = (ball: Ball, below: Ball, dt: number) => {
    const { lean } = ball;
    const upper = above(ball);
    const angleBefore = lean.angle;
    stepLean(lean, ball.r, below.r, upper?.lean.angle ?? 0, dt);
    const seated = (ball.r + below.r) * SEATED;
    ball.gap += (seated - ball.gap) * (1 - Math.exp(-dt * 18));
    ball.x = below.x + Math.sin(lean.angle) * ball.gap;
    ball.y = below.y - Math.cos(lean.angle) * ball.gap;
    // It rolls over the ball below, so it turns further than it leans.
    ball.rot += (lean.angle - angleBefore) * (1 + below.r / ball.r);

    // Dressed until it has really gone, or nobody would see it panic.
    const falling = balanceOf(lean, ball.r, below.r) === "falling";
    const isHead = !upper && (!falling || ball.headFor > 0.25);
    if (isHead && ball.headFor < 0.25 && ball.headFor + dt >= 0.25) {
      // It picks up the scarf an earlier snowman left here.
      scarf = null;
    }
    let alarm = 0;
    if (isHead) {
      for (let b = ball; b.below; b = b.below) {
        alarm = Math.max(alarm, alarmOf(b.lean, b.r, b.below.r));
      }
    }
    // Scared at once, relieved slowly.
    const settling = alarm > ball.alarm ? 18 : 2.2;
    ball.alarm += (alarm - ball.alarm) * (1 - Math.exp(-dt * settling));
    if (alarm === 0 && ball.alarm < 0.03) ball.alarm = 0;
    ball.flail += dt * 17;
    // A new head takes over quickly: clothes come off faster than they go on.
    ball.headFor = isHead
      ? ball.headFor + dt
      : Math.max(0, Math.min(ball.headFor, 0.6) - dt * 4);

    if (Math.abs(lean.angle) < ROLLS_OFF_AT) return;
    const speed = lean.spin * ball.gap;
    const { angle } = lean;
    dropScarf(ball);
    dropAbove(ball);
    toAir(ball);
    ball.vx = speed * Math.cos(angle) + Math.sign(angle) * 60;
    ball.vy = Math.abs(speed * Math.sin(angle));
    // Rolling off one way kicks the ball underneath the other way.
    if (!below.below) {
      below.vx -= ball.vx * Math.min(0.6, 0.3 * (ball.r / below.r) ** 2);
    } else {
      below.lean.spin -= Math.sign(angle) * 1.2;
    }
  };

  /** A big ball presses into the snow, throws some up and shakes its neighbours. */
  const landOn = (place: Place, ball: Ball, x: number) => {
    const force = thump(ball.r, ball.vy);
    const shelf = shelfOf(world, place);
    const soft = place === "ground" ? 0.3 : 1;
    shelf.bank?.dent(x, ball.r * (1 + force * 0.6), (0.3 + 0.6 * force) * soft);
    powder.puff(ball.x, ball.y + ball.r - 3, Math.round(3 + 16 * force), 0, 0.5 + 0.7 * force);
    for (const other of balls) {
      if (other.mode !== "resting" || !other.below) continue;
      if (other.place !== place) continue;
      const away = other.x - x;
      const near = 1 - Math.abs(away) / THUMP_REACH;
      if (near > 0) other.lean.spin += Math.sign(away || 1) * near * force * 3.5;
    }
    ball.mode = "resting";
    ball.place = place;
    ball.x = x;
    ball.y = place === "ground" ? ball.y - shelf.y : -ball.r;
    ball.vx *= 0.35 + 0.4 * heft(ball.r);
    ball.vy = 0;
  };

  const onScreen = (ball: Ball) => {
    if (ball.mode !== "resting") return { x: ball.x, y: ball.y };
    const shelf = shelfOf(world, ball.place);
    return { x: ball.x + shelf.x, y: ball.y + shelf.y };
  };

  /** Snow gathers on a ball that is left alone and falls off one that isn't. */
  const stepCap = (ball: Ball, dt: number) => {
    const shaken =
      ball.mode !== "resting" ||
      Math.abs(ball.vx) > 25 ||
      Math.abs(ball.lean.spin) > 1.2;
    if (!shaken) {
      ball.cap = Math.min(1, ball.cap + dt / CAP_SECONDS);
      return;
    }
    if (ball.cap > 0.15) {
      const { x, y } = onScreen(ball);
      powder.puff(x, y - ball.r, Math.round(3 + 8 * ball.cap), ball.vx, 0.5);
    }
    ball.cap = 0;
  };

  const stepAir = (ball: Ball, dt: number) => {
    const previousY = ball.y;
    ball.vy = Math.min(1500, ball.vy + GRAVITY * dt);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.rot += (ball.vx * dt) / ball.r;

    if (ball.vy > 0) {
      for (const other of balls) {
        if (other.mode !== "resting" || above(other)) continue;
        const shelf = shelfOf(world, other.place);
        const x = ball.x - shelf.x;
        const y = ball.y - shelf.y;
        const dx = x - other.x;
        const dy = other.y - y;
        const angle = Math.atan2(dx, dy);
        const distance = Math.hypot(dx, dy);
        if (distance > (ball.r + other.r) * 0.95) continue;
        // Too far round the side to sit on it: it carries on down.
        if (Math.abs(angle) > 1) continue;
        if (stackSize(other) >= TALLEST) collapse(other, ball);
        else if (ball.vy > SHATTER_SPEED) burstOnStack(ball, other);
        else seat(ball, other, x, y, angle, distance);
        return;
      }
      const x = ball.x - ledge.x;
      if (
        ledge.bank &&
        !isBuried(world, ball.x) &&
        x > 0 &&
        x < ledge.bank.width &&
        previousY < ledge.y &&
        ball.y + ball.r >= ledge.y
      ) {
        if (ball.vy > SHATTER_SPEED) shatterOnLedge(ball);
        else landOn("ledge", ball, x);
        return;
      }
    }

    if (ball.x < -80 || ball.x > world.width + 80) {
      remove(ball);
    } else if (
      ball.y + ball.r * 0.7 >
      world.height - world.ground.heightAt(ball.x)
    ) {
      wakeGround();
      const inside = ball.x > ball.r && ball.x < world.width - ball.r;
      if (inside && ball.vy >= 0 && ball.vy <= SHATTER_SPEED) {
        landOn("ground", ball, ball.x);
        return;
      }
      world.ground.heap(ball.x, Math.min(500, areaOf(ball.r) * 0.35));
      powder.puff(ball.x, world.height - 10, 18, ball.vx, 1.3);
      remove(ball);
    }
  };

  const stepResting = (ball: Ball, bank: SnowBank, dt: number) => {
    if (ball.below) {
      stepStacked(ball, ball.below, dt);
      return;
    }
    if (above(ball)) ball.vx = 0;
    const dx = ball.vx * dt;
    ball.x += dx;
    ball.rot += dx / ball.r;
    ball.vx *= Math.exp(-dt * rollingDrag(ball.r));
    if (Math.abs(ball.vx) < 4) ball.vx = 0;
    if (Math.abs(dx) > 0.1) {
      const reach = ball.r * 0.5;
      const swept = bank.sweep(ball.x - reach, ball.x + reach, 0.7);
      grow(ball, Math.min(swept, Math.abs(dx) * PICK_UP));
    }
    stepHop(ball, dt);
    if (ball.place === "ground") {
      // On top of a deep pile, a little sunk in.
      const y = -bank.heightAt(ball.x) - ball.r * 0.72 - ball.hop;
      ball.y += (y - ball.y) * (1 - Math.exp(-dt * 16));
      if (ball.x < 0 || ball.x > bank.width) {
        dropAbove(ball);
        remove(ball);
      }
      return;
    }
    // It sits in a hollow, so a deep drift never swallows it.
    const hollow = ball.r * 1.4;
    bank.carve(
      ball.x - hollow,
      ball.x + hollow,
      ball.r * 0.45,
      1 - Math.exp(-dt * 14),
    );
    ball.y = -ball.r * 0.94 - bank.heightAt(ball.x) * 0.25 - ball.hop;
    if (ball.x < -ball.r * 0.2 || ball.x > bank.width + ball.r * 0.2) {
      dropAbove(ball);
      toAir(ball);
    }
  };

  const stepHop = (ball: Ball, dt: number) => {
    if (ball.hopSpeed === 0 && ball.hop <= 0) return;
    ball.hopSpeed -= GRAVITY * dt;
    ball.hop += ball.hopSpeed * dt;
    if (ball.hop > 0) return;
    // Snow swallows most of the fall.
    const back = -ball.hopSpeed * 0.28;
    ball.hop = 0;
    ball.hopSpeed = back > 45 ? back : 0;
    if (back <= 45) return;
    const { x, y } = onScreen(ball);
    powder.puff(x, y + ball.r - 3, 4, 0, 0.45);
  };

  /**
   * The ground reaches what stands on the ledge. Taken slowly, it steps over
   * onto the pile; the harder they meet, the more balls break, lowest first.
   */
  const moveToGround = (base: Ball, force: number) => {
    const column = [base];
    for (let next = above(base); next; next = above(next)) column.push(next);
    for (const ball of column) {
      ball.x += ledge.x;
      ball.y += ledge.y - world.height;
      ball.place = "ground";
      ball.vx = 0;
    }
    wakeGround();
    const broken = column.slice(0, breaking(force, column.length));
    if (broken.length === 0) {
      toss(base, force * 0.6);
      return;
    }
    const left = column.slice(broken.length);
    if (left.length === 0) dropScarf(column[column.length - 1]);
    for (const ball of left) {
      toAir(ball);
      ball.vx = random(-30, 30);
      ball.vy = -90 * force;
    }
    for (const ball of broken) {
      const { x, y } = onScreen(ball);
      powder.puff(x, y, 14, 0, 0.8 + 0.8 * force);
    }
    crumble(broken, 0.7, "ground");
  };

  /** The ledge has gone down into the ground here, and left its scarf there. */
  const scarfToGround = () => {
    if (scarf?.place !== "ledge" || !isBuried(world, scarf.x + ledge.x)) return;
    scarf.x += ledge.x;
    scarf.y += ledge.y - world.height;
    scarf.place = "ground";
  };

  const grow = (ball: Ball, area: number) => {
    ball.r = Math.min(
      MAX_BALL,
      Math.sqrt(ball.r * ball.r + (area * PACKING) / Math.PI),
    );
  };

  const collide = () => {
    const bases = balls.filter((b) => b.mode === "resting" && !b.below);
    for (let i = 0; i < bases.length; i++) {
      for (let j = i + 1; j < bases.length; j++) {
        const a = bases[i];
        const b = bases[j];
        if (a.place !== b.place) continue;
        const gap = Math.abs(b.x - a.x) - (a.r + b.r) * 0.92;
        if (gap >= 0) continue;
        const side = b.x >= a.x ? 1 : -1;
        const aFixed = Boolean(above(a));
        const bFixed = Boolean(above(b));
        if (aFixed && bFixed) continue;
        const massA = aFixed ? Infinity : a.r * a.r;
        const massB = bFixed ? Infinity : b.r * b.r;
        const aShare = aFixed ? 0 : bFixed ? 1 : massB / (massA + massB);
        a.x += side * gap * aShare;
        b.x -= side * gap * (1 - aShare);
        const closing = (a.vx - b.vx) * side;
        if (closing <= 0) continue;
        // Snow barely bounces.
        const impulse = side * closing * 1.15;
        a.vx -= impulse * aShare;
        b.vx += impulse * (1 - aShare);
        // Hit the foot of a snowman and what stands on it sways, or falls.
        const fixed = aFixed ? a : bFixed ? b : null;
        const standing = fixed && above(fixed);
        if (standing) {
          const push = fixed === a ? side : -side;
          standing.lean.spin += push * Math.min(8, closing * 0.011);
        }
      }
    }
  };

  const stepScarf = (dt: number) => {
    if (!scarf) return;
    const { bank } = shelfOf(world, scarf.place);
    if (!bank) return;
    scarf.age += dt;
    if (scarf.age > SCARF_SECONDS || scarf.x < 0 || scarf.x > bank.width) {
      scarf = null;
      return;
    }
    // On thin snow it lies on the ledge itself, carrot and all.
    const surface = Math.min(
      -bank.heightAt(scarf.x) - scarf.r * 0.12,
      -scarf.r * 0.62,
    );
    scarf.vy += 1100 * dt;
    scarf.y += scarf.vy * dt;
    if (scarf.y < surface) return;
    scarf.y = surface;
    scarf.vy = 0;
  };

  const isBallMoving = (ball: Ball) => {
    if (ball.mode !== "resting" || ball.vx !== 0) return true;
    if (ball.hop > 0 || ball.hopSpeed !== 0) return true;
    if (!ball.below) return false;
    const seated = (ball.r + ball.below.r) * SEATED;
    return (
      Math.abs(ball.lean.spin) > 0.02 ||
      ball.alarm > 0 ||
      Math.abs(ball.gap - seated) > 0.2 ||
      (ball.headFor > 0 && ball.headFor < 0.7)
    );
  };

  /** Rolled over by the pointer, the scarf is pushed along. */
  const nudgeScarf = (from: number, to: number) => {
    if (scarf?.place !== "ledge") return;
    if (scarf.x <= Math.min(from, to) - 8) return;
    if (scarf.x >= Math.max(from, to) + 8) return;
    scarf.x = to + Math.sign(to - from) * 8;
  };

  /** Takes a ball into the hand; whatever stood on it falls. */
  const pickUp = (ball: Ball) => {
    dropAbove(ball);
    toAir(ball);
    ball.mode = "held";
  };

  /** Takes everything away, for a ledge that is gone or laid out anew. */
  const clear = () => {
    heaps = [];
    scarf = null;
    balls = balls.filter((ball) => ball.mode !== "resting");
  };

  /** The physics takes `dt`, a small step; the weather all of `elapsed`. */
  const step = (dt: number, elapsed: number) => {
    for (const ball of [...balls]) {
      if (ball.mode === "air" && balls.includes(ball)) stepAir(ball, dt);
      else if (ball.mode === "resting") {
        const { bank } = shelfOf(world, ball.place);
        if (bank) stepResting(ball, bank, dt);
      }
      stepCap(ball, elapsed);
    }
    collide();
    for (const { slump, place } of heaps) {
      const { bank } = shelfOf(world, place);
      bank?.heap(slump.x, slump.step(dt), slump.spread);
      // The heap keeps settling for a moment after the last piece is down.
      if (slump.done) wakeGround();
    }
    heaps = heaps.filter(({ slump }) => !slump.done);
    stepScarf(elapsed);
  };

  return {
    get balls(): readonly Ball[] {
      return balls;
    },
    get heaps(): readonly Heap[] {
      return heaps;
    },
    /** Something of theirs is on the ground. */
    get onGround() {
      return (
        scarf?.place === "ground" ||
        heaps.some(({ place }) => place === "ground") ||
        balls.some((b) => b.mode === "resting" && b.place === "ground")
      );
    },
    get scarf() {
      return scarf;
    },
    get moving() {
      return (
        heaps.length > 0 ||
        (scarf !== null && scarf.vy !== 0) ||
        balls.some(isBallMoving)
      );
    },
    add: (ball: Parameters<typeof makeBall>[0]) => {
      balls.push(makeBall(ball));
    },
    above,
    clear,
    grow,
    moveToGround,
    nudgeScarf,
    onScreen,
    pickUp,
    resting: restingBalls,
    scarfToGround,
    setOut,
    step,
    toss,
  };
}
