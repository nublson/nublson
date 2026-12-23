import {
  balanceOf,
  isCrushed,
  land,
  ROLLS_OFF_AT,
  stepLean,
  type Lean,
} from "./balance";
import { SnowBank } from "./bank";
import {
  drawBall,
  drawBank,
  drawFace,
  drawScarf,
  drawArms,
  makePaints,
  type Paints,
} from "./draw";

/** Marks the element whose top edge collects snow; the first on a page wins. */
const LEDGE_SELECTOR = "[data-snow-ledge]";
/** Room above the ledge for a snowman, and either side for a ball at the edge. */
const LEDGE_ROOM = 190;
const LEDGE_SIDE = 40;
const LEDGE_DROP = 8;

const GRAVITY = 1800;
const MAX_BALL = 30;
const MIN_BALL = 5;
/** Share of swept snow that sticks to a ball; the rest is powder. */
const PACKING = 0.45;
/** Landing faster than this (px/s) shatters a ball into a mound. */
const SHATTER_SPEED = 620;
/** Two balls already make a snowman; one more than this brings it down. */
const TALLEST = 3;
/** Distance between stacked centres, as a share of both radii: snow packs. */
const SEATED = 0.82;
const REGROW_SECONDS = 45;

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  sway: number;
  phase: number;
  alpha: number;
  /** Drifted in under the ledge from the side, so it may be there. */
  driftedIn: boolean;
}

interface Powder {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
}

/**
 * On the ledge, x and y are measured from its top-left corner, so a ball
 * scrolls with the page. In the air or in the hand they are viewport
 * coordinates.
 */
interface Ball {
  mode: "ledge" | "air" | "held";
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
}

const random = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
const areaOf = (r: number) => Math.PI * r * r;
const upright = (): Lean => ({ angle: 0, spin: 0, rest: 0 });

function groundProfile(width: number) {
  const scale = width < 640 ? 0.7 : 1;
  const a = random(0, 6);
  const b = random(0, 6);
  return (x: number) => {
    const edge = Math.abs(x / width - 0.5) * 2;
    const wave = Math.sin(x / 95 + a) * 2 + Math.sin(x / 37 + b);
    return scale * (8 + edge * edge * 13 + wave);
  };
}

function ledgeProfile(width: number) {
  const a = random(0, 6);
  return (x: number) => {
    const end = clamp(Math.min(x, width - x) / 12, 0, 1);
    const wave = Math.sin(x / 70 + a) * 1.3 + Math.sin(x / 23 + a * 2) * 0.5;
    return (9 + wave) * Math.sqrt(1 - (1 - end) ** 2);
  };
}

function resizeCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): number {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }
  return dpr;
}

export interface SnowCanvases {
  /** Fixed, behind the page: falling flakes. */
  back: HTMLCanvasElement;
  /** Absolute, moves with the page: snow and balls on the ledge. */
  ledge: HTMLCanvasElement;
  /** Fixed, above the page: the ground, balls in flight and powder. */
  front: HTMLCanvasElement;
}

export function startSnow(canvases: SnowCanvases): () => void {
  const backCtx = canvases.back.getContext("2d");
  const ledgeCtx = canvases.ledge.getContext("2d");
  const frontCtx = canvases.front.getContext("2d");
  if (!backCtx || !ledgeCtx || !frontCtx) return () => {};

  const root = document.documentElement;
  let width = 0;
  let height = 0;
  let flakes: Flake[] = [];
  let powder: Powder[] = [];
  let balls: Ball[] = [];
  let ground = new SnowBank(1, () => 0);

  let ledgeEl: Element | null = null;
  let ledgeBank: SnowBank | null = null;
  let ledgeX = 0;
  let ledgeY = 0;
  let ledgeBottom = 0;
  let nextLedgeLookup = 0;

  let pointer: { x: number; y: number; t: number } | null = null;
  let pointerVx = 0;
  let pointerVy = 0;
  let held: Ball | null = null;
  let heldPointer = -1;
  let grabX = 0;
  let grabY = 0;
  let swallowClick = false;
  /** Swept snow not yet big enough to be a ball, and which way it's going. */
  let packed = 0;
  let packedDir = 0;

  let dark = root.classList.contains("dark");
  let paints: Paints = makePaints(dark);
  let frame = 0;
  let last = performance.now();

  // --- Scene -------------------------------------------------------------

  const makeFlake = (y: number): Flake => {
    const size = Math.random();
    return {
      x: random(0, width),
      y,
      r: 0.7 + size * 0.9,
      speed: 16 + size * 26 + random(0, 8),
      sway: random(3, 10),
      phase: random(0, 6),
      alpha: 0.3 + size * 0.5,
      driftedIn: false,
    };
  };

  const layout = () => {
    const nextWidth = root.clientWidth;
    const nextHeight = window.innerHeight;
    if (nextWidth === width && nextHeight === height) return;
    const widthChanged = nextWidth !== width;
    width = nextWidth;
    height = nextHeight;
    // Mobile browsers change the height as their toolbar hides: keep the snow.
    if (!widthChanged) return;
    ground = new SnowBank(width, groundProfile(width));
    const count = Math.round(clamp((width * height) / 9000, 30, 150));
    flakes = Array.from({ length: count }, () => makeFlake(random(0, height)));
  };

  const findLedge = (now: number) => {
    if (!ledgeEl?.isConnected) {
      if (ledgeEl) {
        ledgeEl = null;
        ledgeBank = null;
        balls = balls.filter((ball) => ball.mode !== "ledge");
      }
      if (now < nextLedgeLookup) return;
      nextLedgeLookup = now + 400;
      ledgeEl = document.querySelector(LEDGE_SELECTOR);
      if (!ledgeEl) return;
    }
    const rect = ledgeEl.getBoundingClientRect();
    ledgeX = rect.left;
    ledgeY = rect.top;
    ledgeBottom = rect.bottom;
    if (rect.width < 1) {
      ledgeBank = null;
    } else if (!ledgeBank || Math.abs(ledgeBank.width - rect.width) > 1) {
      ledgeBank = new SnowBank(rect.width, ledgeProfile(rect.width), 0.6);
      balls = balls.filter((ball) => ball.mode !== "ledge");
    }
  };

  const puff = (x: number, y: number, count: number, vx = 0, power = 1) => {
    for (let i = 0; i < count && powder.length < 160; i++) {
      powder.push({
        x: x + random(-6, 6),
        y: y + random(-5, 0),
        vx: vx * random(0.1, 0.45) + random(-55, 55) * power,
        vy: random(-190, -40) * power,
        r: random(0.8, 2.6),
        life: random(0.4, 0.9),
      });
    }
  };

  // --- Snowballs -----------------------------------------------------------

  const above = (ball: Ball) => balls.find((other) => other.below === ball);

  const stackSize = (ball: Ball) => {
    let base = ball;
    while (base.below) base = base.below;
    let size = 1;
    for (let next = above(base); next; next = above(next)) size++;
    return size;
  };

  const toAir = (ball: Ball) => {
    if (ball.mode === "ledge") {
      ball.x += ledgeX;
      ball.y += ledgeY;
    }
    ball.mode = "air";
    ball.below = null;
    ball.lean = upright();
    ball.headFor = 0;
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

  const shatterOnLedge = (ball: Ball) => {
    const x = ball.x - ledgeX;
    ledgeBank?.heap(x, areaOf(ball.r) * 0.6);
    puff(ball.x, ledgeY - 6, 14);
    remove(ball);
  };

  /** One ball too many: the whole snowman comes down in a heap. */
  const collapse = (top: Ball, extra: Ball) => {
    let area = areaOf(extra.r);
    const x = top.x;
    for (let ball: Ball | null = top; ball; ball = ball.below) {
      area += areaOf(ball.r);
      puff(ledgeX + ball.x, ledgeY + ball.y, 14, 0, 1.4);
      remove(ball);
    }
    remove(extra);
    ledgeBank?.heap(x, area * 0.7);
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
    ball.mode = "ledge";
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
    puff(ledgeX + other.x, ledgeY + other.y - other.r, 4, 0, 0.5);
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
      const x = ledgeX + ball.x;
      dropAbove(ball);
      puff(x, ledgeY + ball.y, 18, 0, 1.2);
      ledgeBank?.heap(ball.x, areaOf(ball.r) * 0.7);
      remove(ball);
      return;
    }
  };

  /** Thrown down too hard: it bursts, and what it hit gets a knock. */
  const burstOnStack = (ball: Ball, other: Ball) => {
    puff(ball.x, ball.y, 18, ball.vx, 1.2);
    ledgeBank?.heap(other.x, areaOf(ball.r) * 0.4);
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

    const isHead = !upper && balanceOf(lean, ball.r, below.r) === "steady";
    // A new head takes over quickly: clothes come off faster than they go on.
    ball.headFor = isHead
      ? ball.headFor + dt
      : Math.max(0, Math.min(ball.headFor, 0.6) - dt * 4);

    if (Math.abs(lean.angle) < ROLLS_OFF_AT) return;
    const speed = lean.spin * ball.gap;
    const { angle } = lean;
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

  const stepAir = (ball: Ball, dt: number) => {
    const previousY = ball.y;
    ball.vy = Math.min(1500, ball.vy + GRAVITY * dt);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.rot += (ball.vx * dt) / ball.r;

    if (ledgeBank && ball.vy > 0) {
      const x = ball.x - ledgeX;
      const y = ball.y - ledgeY;
      for (const other of balls) {
        if (other.mode !== "ledge" || above(other)) continue;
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
      if (
        x > 0 &&
        x < ledgeBank.width &&
        previousY < ledgeY &&
        ball.y + ball.r >= ledgeY
      ) {
        if (ball.vy > SHATTER_SPEED) {
          shatterOnLedge(ball);
          return;
        }
        puff(ball.x, ledgeY - 3, 5, 0, 0.6);
        ball.mode = "ledge";
        ball.x = x;
        ball.y = -ball.r;
        ball.vx *= 0.5;
        ball.vy = 0;
        return;
      }
    }

    if (ball.x < -80 || ball.x > width + 80) {
      remove(ball);
    } else if (ball.y + ball.r * 0.5 > height - ground.heightAt(ball.x)) {
      ground.heap(ball.x, Math.min(500, areaOf(ball.r) * 0.35));
      puff(ball.x, height - 10, 18, ball.vx, 1.3);
      remove(ball);
    }
  };

  const stepOnLedge = (ball: Ball, bank: SnowBank, dt: number) => {
    if (ball.below) {
      stepStacked(ball, ball.below, dt);
      return;
    }
    if (above(ball)) ball.vx = 0;
    const dx = ball.vx * dt;
    ball.x += dx;
    ball.rot += dx / ball.r;
    ball.vx *= Math.exp(-dt * 2.4);
    if (Math.abs(ball.vx) < 4) ball.vx = 0;
    if (Math.abs(dx) > 0.1) {
      const reach = ball.r * 0.5;
      grow(ball, bank.sweep(ball.x - reach, ball.x + reach, 0.7));
    }
    ball.y = -ball.r * 0.94 - bank.heightAt(ball.x) * 0.25;
    if (ball.x < -ball.r * 0.2 || ball.x > bank.width + ball.r * 0.2) {
      dropAbove(ball);
      toAir(ball);
    }
  };

  const grow = (ball: Ball, area: number) => {
    ball.r = Math.min(
      MAX_BALL,
      Math.sqrt(ball.r * ball.r + (area * PACKING) / Math.PI),
    );
  };

  const collide = () => {
    const bases = balls.filter((b) => b.mode === "ledge" && !b.below);
    for (let i = 0; i < bases.length; i++) {
      for (let j = i + 1; j < bases.length; j++) {
        const a = bases[i];
        const b = bases[j];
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

  // --- Pointer -------------------------------------------------------------

  const ballAt = (x: number, y: number, slack: number) =>
    balls.findLast((ball) => {
      const onLedge = ball.mode === "ledge";
      const dx = ball.x + (onLedge ? ledgeX : 0) - x;
      const dy = ball.y + (onLedge ? ledgeY : 0) - y;
      return Math.hypot(dx, dy) < ball.r + slack;
    });

  const setCursor = (cursor: "grab" | "grabbing" | null) => {
    if (cursor === (root.dataset.snowCursor ?? null)) return;
    if (cursor) root.dataset.snowCursor = cursor;
    else delete root.dataset.snowCursor;
  };

  const sweepGround = (fromX: number, x: number, y: number) => {
    const surface = height - ground.heightAt(x);
    if (y < surface - 3) return;
    const reach = 10;
    const area = ground.sweep(
      Math.min(fromX, x) - reach,
      Math.max(fromX, x) + reach,
    );
    puff(x, Math.min(y, height - 4), Math.min(12, area / 25), pointerVx);
  };

  const pushLedge = (fromX: number, x: number, y: number) => {
    if (!ledgeBank) return;
    const from = fromX - ledgeX;
    const to = x - ledgeX;
    const depth = y - ledgeY;
    const top = Math.max(12, ledgeBank.heightAt(to) + 5);
    const dir = Math.sign(to - from);
    if (dir === 0 || depth < -top || depth > 9) {
      packed = 0;
      return;
    }
    if (dir !== packedDir) {
      packedDir = dir;
      packed = 0;
    }
    const area = ledgeBank.sweep(
      Math.min(from, to) - 5,
      Math.max(from, to) + 5,
      0.96,
    );
    if (area > 12) puff(x, ledgeY - 4, Math.min(5, area / 18), pointerVx, 0.7);

    // The nearest free ball that is ahead of the pointer, or was passed over.
    const ball = balls.find(
      (b) =>
        b.mode === "ledge" &&
        !b.below &&
        !above(b) &&
        (b.x - from) * dir > -b.r * 0.5 &&
        (b.x - to) * dir < b.r + 4,
    );
    if (ball) {
      grow(ball, area);
      const contact = to + dir * ball.r * 0.75;
      if ((contact - ball.x) * dir > 0) {
        ball.rot += (contact - ball.x) / ball.r;
        ball.x = contact;
      }
      ball.vx = clamp(pointerVx * 0.8, -700, 700);
      return;
    }
    packed += area * PACKING;
    if (packed > areaOf(MIN_BALL) && to > 0 && to < ledgeBank.width) {
      balls.push({
        mode: "ledge",
        x: to + dir * MIN_BALL,
        y: -MIN_BALL,
        vx: clamp(pointerVx * 0.8, -700, 700),
        vy: 0,
        r: MIN_BALL,
        rot: 0,
        seed: Math.floor(random(1, 1e6)),
        below: null,
        lean: upright(),
        gap: 0,
        headFor: 0,
      });
      packed = 0;
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    const { clientX: x, clientY: y } = event;
    const now = performance.now();
    const from = pointer && now - pointer.t < 120 ? pointer : { x, y, t: now };
    const dt = Math.max(4, now - from.t) / 1000;
    pointerVx += ((x - from.x) / dt - pointerVx) * 0.4;
    pointerVy += ((y - from.y) / dt - pointerVy) * 0.4;
    pointer = { x, y, t: now };
    if (held) return;
    sweepGround(from.x, x, y);
    pushLedge(from.x, x, y);
    if (event.pointerType === "mouse") {
      setCursor(ballAt(x, y, 2) ? "grab" : null);
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    swallowClick = false;
    if (!event.isPrimary || event.button !== 0) return;
    const { clientX: x, clientY: y } = event;
    pointer = { x, y, t: performance.now() };
    pointerVx = 0;
    pointerVy = 0;
    const ball = ballAt(x, y, event.pointerType === "touch" ? 12 : 2);
    if (!ball) return;
    event.preventDefault();
    event.stopPropagation();
    dropAbove(ball);
    toAir(ball);
    ball.mode = "held";
    held = ball;
    heldPointer = event.pointerId;
    grabX = ball.x - x;
    grabY = ball.y - y;
    swallowClick = true;
    setCursor("grabbing");
  };

  const release = (event: PointerEvent) => {
    if (!held || event.pointerId !== heldPointer) return;
    const still = !pointer || performance.now() - pointer.t > 80;
    held.mode = "air";
    held.vx = still ? 0 : clamp(pointerVx, -1600, 1600);
    held.vy = still ? 0 : clamp(pointerVy, -1400, 1400);
    held = null;
    setCursor(null);
  };

  /** While a ball is in the hand, the page underneath must not react. */
  const blockWhileHeld = (event: Event) => {
    if (held) event.preventDefault();
  };
  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (held || ballAt(touch.clientX, touch.clientY, 12)) {
      event.preventDefault();
    }
  };
  const onClick = (event: MouseEvent) => {
    if (!swallowClick) return;
    swallowClick = false;
    // Keyboard clicks (detail 0) are never the end of a drag.
    if (event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
  };

  // --- Frame ---------------------------------------------------------------

  const overLedge = (x: number) =>
    ledgeBank !== null && x > ledgeX && x < ledgeX + ledgeBank.width;

  /**
   * The ledge is solid: snow from above lands on it, and the section under it
   * stays dry except for flakes the wind carries in from the sides.
   */
  const stepFlake = (flake: Flake, wind: number, dt: number) => {
    const wasBeside = !overLedge(flake.x);
    flake.phase += dt * 0.7;
    flake.x += (wind + Math.cos(flake.phase) * flake.sway) * dt;
    flake.y += flake.speed * dt;
    if (flake.x < -6) flake.x += width + 12;
    else if (flake.x > width + 6) flake.x -= width + 12;
    if (flake.y > height + 4) {
      Object.assign(flake, makeFlake(-4));
      return;
    }

    const under =
      overLedge(flake.x) && flake.y > ledgeY - 1 && flake.y < ledgeBottom;
    if (!under) {
      flake.driftedIn = false;
    } else if (wasBeside) {
      flake.driftedIn = true;
    } else if (!flake.driftedIn) {
      if (flake.y < ledgeY + 6) ledgeBank?.heap(flake.x - ledgeX, flake.r * 4);
      // Spread out, so scrolling the section past doesn't bring a flurry.
      Object.assign(flake, makeFlake(-random(4, height * 0.6)));
    }
  };

  const update = (dt: number, now: number) => {
    layout();
    findLedge(now);
    ground.step(dt, REGROW_SECONDS);
    ledgeBank?.step(dt, REGROW_SECONDS);

    // A slow breeze that keeps changing its mind.
    const seconds = now / 1000;
    const wind = Math.sin(seconds / 11) * 13 + Math.sin(seconds / 4.3) * 5;
    for (const flake of flakes) stepFlake(flake, wind, dt);

    if (held && pointer) {
      // In the hand it is the pointer: no easing, no lag.
      held.x = pointer.x + grabX;
      held.y = pointer.y + grabY;
    }
    for (const ball of [...balls]) {
      if (ball.mode === "air" && balls.includes(ball)) stepAir(ball, dt);
      else if (ball.mode === "ledge" && ledgeBank) {
        stepOnLedge(ball, ledgeBank, dt);
      }
    }
    collide();

    powder = powder.filter((grain) => {
      grain.life -= dt;
      grain.vy += 700 * dt;
      const wasAbove = grain.y <= ledgeY;
      grain.x += grain.vx * dt;
      grain.y += grain.vy * dt;
      // Powder settles on the ledge instead of falling through it.
      if (wasAbove && grain.y > ledgeY && overLedge(grain.x)) return false;
      return grain.life > 0;
    });
  };

  const drawLedge = () => {
    const { ledge } = canvases;
    if (!ledgeBank) {
      ledge.style.display = "none";
      return;
    }
    // Clamped to the page so a ball at the edge never adds a scrollbar.
    const left = Math.max(0, ledgeX - LEDGE_SIDE);
    const right = Math.min(width, ledgeX + ledgeBank.width + LEDGE_SIDE);
    const top = ledgeY + window.scrollY - LEDGE_ROOM;
    ledge.style.display = "block";
    ledge.style.transform = `translate(${left}px, ${top}px)`;
    const h = LEDGE_ROOM + LEDGE_DROP;
    const dpr = resizeCanvas(ledge, right - left, h);
    ledgeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ledgeCtx.clearRect(0, 0, right - left, h);
    // Off screen: nothing to paint.
    if (ledgeY < -20 || ledgeY - LEDGE_ROOM > height) return;
    ledgeCtx.translate(ledgeX - left, LEDGE_ROOM);
    drawBank(ledgeCtx, ledgeBank, paints, 2);

    const onLedge = balls.filter((ball) => ball.mode === "ledge");
    const heads = onLedge.filter((ball) => ball.headFor > 0.25);
    for (const head of heads) {
      const body = head.below;
      if (body) drawArms(ledgeCtx, body, pop(head.headFor), paints);
    }
    for (const ball of onLedge) drawBall(ledgeCtx, ball, paints);
    for (const head of heads) {
      const body = head.below;
      if (!body) continue;
      const tilt = head.lean.angle * 1.4;
      drawScarf(ledgeCtx, head, body, tilt, pop(head.headFor), paints);
      drawFace(ledgeCtx, head, tilt, pop(head.headFor), paints);
    }
  };

  /** 0 to 1 with a small overshoot, starting a quarter second after stacking. */
  const pop = (seconds: number) => {
    const t = clamp((seconds - 0.25) / 0.35, 0, 1) - 1;
    return 1 + 2.7 * t ** 3 + 1.7 * t ** 2;
  };

  const draw = () => {
    const dpr = resizeCanvas(canvases.back, width, height);
    resizeCanvas(canvases.front, width, height);

    backCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    backCtx.clearRect(0, 0, width, height);
    backCtx.fillStyle = paints.flake;
    for (const flake of flakes) {
      const { x } = flake;
      // Thinner behind the text column, so reading stays easy.
      const inColumn = Math.abs(x - width / 2) < 336 ? 0.55 : 1;
      const fadeIn = clamp(flake.y / 120, 0, 1);
      backCtx.globalAlpha = flake.alpha * fadeIn * inColumn;
      backCtx.beginPath();
      backCtx.arc(x, flake.y, flake.r, 0, Math.PI * 2);
      backCtx.fill();
    }
    backCtx.globalAlpha = 1;

    drawLedge();

    frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    frontCtx.clearRect(0, 0, width, height);
    frontCtx.save();
    frontCtx.translate(0, height);
    drawBank(frontCtx, ground, paints, 0);
    frontCtx.restore();
    for (const ball of balls) {
      if (ball.mode !== "ledge") drawBall(frontCtx, ball, paints);
    }
    frontCtx.fillStyle = paints.powder;
    for (const grain of powder) {
      frontCtx.globalAlpha = clamp(grain.life * 3, 0, 1);
      frontCtx.beginPath();
      frontCtx.arc(grain.x, grain.y, grain.r, 0, Math.PI * 2);
      frontCtx.fill();
    }
    frontCtx.globalAlpha = 1;
  };

  const tick = (now: number) => {
    const dt = clamp((now - last) / 1000, 0, 1 / 30);
    last = now;
    const isDark = root.classList.contains("dark");
    if (isDark !== dark) {
      dark = isDark;
      paints = makePaints(dark);
    }
    update(dt, now);
    draw();
    frame = requestAnimationFrame(tick);
  };

  const abort = new AbortController();
  const { signal } = abort;
  const capture = { capture: true, signal };
  window.addEventListener("pointermove", onPointerMove, {
    passive: true,
    signal,
  });
  window.addEventListener("pointerdown", onPointerDown, capture);
  window.addEventListener("pointerup", release, capture);
  window.addEventListener("pointercancel", release, capture);
  window.addEventListener("click", onClick, capture);
  window.addEventListener("mousedown", blockWhileHeld, capture);
  window.addEventListener("dragstart", blockWhileHeld, capture);
  window.addEventListener("touchstart", onTouchStart, {
    capture: true,
    passive: false,
    signal,
  });
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    abort.abort();
    setCursor(null);
  };
}
