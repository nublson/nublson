import { PanSession, type PanInfo } from "motion";
import {
  alarmOf,
  balanceOf,
  SAFE_SWAY,
  isCrushed,
  land,
  ROLLS_OFF_AT,
  stepLean,
  type Lean,
} from "./balance";
import { CELL, SnowBank } from "./bank";
import {
  drawBall,
  drawBank,
  drawCap,
  drawFace,
  drawScarf,
  drawArms,
  drawFallenScarf,
  drawPiece,
  makePaints,
  type Paints,
} from "./draw";
import { drift, dunes, type TextBox } from "./profiles";
import { STIRS_FROM, stir, type Gust } from "./gust";
import { keepScene, keptScene, starters, type RestingBall } from "./scene";
import { Jolt, meeting } from "./jolt";
import { Slump } from "./slump";
import { heft, rollingDrag, throwShare, thump } from "./weight";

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
/** How long it has to snow for the ledge, and the ground, to fill up. */
const LEDGE_FULL_SECONDS = 180;
const GROUND_FULL_SECONDS = 600;
/** Most snow (px² per px rolled) a ball picks up from a deep drift. */
const PICK_UP = 14;

/** With nothing moving but flakes, about 30 frames a second is plenty. */
const IDLE_DELAY_MS = 26;
/** Flakes drift about a pixel in this time; repainting sooner shows nothing. */
const FLAKE_REPAINT_MS = 24;
/** How often resting snow is repainted, to show it slowly growing back. */
const IDLE_REPAINT_MS = 250;

/** A finger gets a 44px target on even the smallest ball. */
const TOUCH_RADIUS = 22;
/** How far a finger may stray from the ledge once it is rolling snow. */
const TOUCH_STRAY = 48;
const SCARF_SECONDS = 20;

/** How long it snows on a ball that is left alone before it wears a full cap. */
const CAP_SECONDS = 50;
/** A hard landing is felt this far along the ledge. */
const THUMP_REACH = 170;

/** Scrolling this fast (px/s) makes the ledge hit the ground at full force. */
const FULL_IMPACT = 1600;
/** Further than this in one frame is a jump to elsewhere, not a scroll. */
const SCROLL_JUMP = 400;

interface Flake {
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

/** Snow that slid off a full ledge, on its way down to the ground. */
interface Spill {
  x: number;
  y: number;
  speed: number;
  /** Sideways, away from the section, so it lands clear of the text. */
  drift: number;
  phase: number;
  r: number;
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

/** What a snowman leaves behind, on the ledge. */
interface FallenScarf {
  x: number;
  y: number;
  vy: number;
  r: number;
  tilt: number;
  age: number;
}

type PanHandlers = ConstructorParameters<typeof PanSession>[1];

const random = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
const areaOf = (r: number) => Math.PI * r * r;
const upright = (): Lean => ({ angle: 0, spin: 0, rest: 0 });

/** The lines of text just above the ledge, which snow must not cover. */
function textsAbove(ledge: Element): TextBox[] {
  const { left, top } = ledge.getBoundingClientRect();
  const walker = document.createTreeWalker(
    ledge.closest("main") ?? document.body,
    NodeFilter.SHOW_TEXT,
  );
  const range = document.createRange();
  const texts: TextBox[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (ledge.contains(node)) break;
    if (!node.nodeValue?.trim()) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      const gap = top - rect.bottom;
      if (gap > 80 || gap < 0) continue;
      texts.push({ left: rect.left - left, right: rect.right - left, gap });
    }
  }
  return texts;
}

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
  /** Powder too fine to see as grains; `r` grows and `life` runs from 1. */
  let mist: Powder[] = [];
  let spills: Spill[] = [];
  let nextSpill = 0;
  /** Seconds it has been snowing; it doesn't count while the tab is hidden. */
  let snowedFor = 0;
  let balls: Ball[] = [];
  let ground = new SnowBank(1, () => 0);
  let groundJolt = new Jolt(ground.heights.length);
  let ledgeJolt = new Jolt(0);
  /** How high the ledge was above the bottom of the screen last frame. */
  let ledgeWas: number | null = null;

  let ledgeEl: Element | null = null;
  let ledgeBank: SnowBank | null = null;
  let ledgeX = 0;
  let ledgeY = 0;
  let ledgeBottom = 0;
  let ledgePageY = 0;
  let nextLedgeLookup = 0;
  /** The page the ledge is on: by the time it's gone, the address is new. */
  let ledgePage = "";
  /** The ledge's last width, which the balls on it are placed by. */
  let ledgeWidth = 0;
  /** The visitor has moved some snow here, so it's worth keeping. */
  let played = false;

  let pointer: { x: number; y: number; t: number } | null = null;
  let pointerVx = 0;
  let pointerVy = 0;
  let held: Ball | null = null;
  let holding: PanSession | null = null;
  let grabX = 0;
  let grabY = 0;
  let swallowClick = false;
  /** Swept snow not yet big enough to be a ball, and which way it's going. */
  let packed = 0;
  let packedDir = 0;
  /** This touch has started rolling snow, so it keeps doing so. */
  let touchRolling = false;
  /** Raises a held ball above the fingertip, so it can be seen. */
  let lift = 0;
  let liftTo = 0;

  let slumps: Slump[] = [];
  let scarf: FallenScarf | null = null;

  /** Resting snow needs a repaint. */
  let dirty = true;
  let lastRepaint = 0;
  let lastFlakes = 0;
  let awakeUntil = 0;
  /** Snow on the ground is still moving until then. */
  let groundUntil = 0;
  let frontWasBusy = false;
  let wasLively = false;
  /** Some flakes are swirling. */
  let gusting = false;
  let idleTimer = 0;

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
      vx: 0,
      vy: 0,
      speed: 16 + size * 26 + random(0, 8),
      sway: random(3, 10),
      phase: random(0, 6),
      alpha: 0.3 + size * 0.5,
      driftedIn: false,
    };
  };

  /** Runs at full speed for a while: something is about to move. */
  const wake = (ms = 700) => {
    awakeUntil = performance.now() + ms;
    if (!idleTimer) return;
    window.clearTimeout(idleTimer);
    idleTimer = 0;
    frame = requestAnimationFrame(tick);
  };

  const wakeGround = () => {
    wake();
    groundUntil = awakeUntil;
  };

  const layout = () => {
    const nextWidth = root.clientWidth;
    const nextHeight = window.innerHeight;
    if (nextWidth === width && nextHeight === height) return;
    const widthChanged = nextWidth !== width;
    width = nextWidth;
    height = nextHeight;
    dirty = true;
    // Mobile browsers change the height as their toolbar hides: keep the snow.
    if (!widthChanged) return;
    ground = new SnowBank(
      width,
      groundProfile(width),
      1,
      dunes(width, height, random(0, 6)),
      Math.min(1, snowedFor / GROUND_FULL_SECONDS),
    );
    groundJolt = new Jolt(ground.heights.length);
    ledgeWas = null;
    spills = [];
    const count = Math.round(clamp((width * height) / 9000, 30, 150));
    flakes = Array.from({ length: count }, () => makeFlake(random(0, height)));
  };

  const findLedge = (now: number) => {
    if (!ledgeEl?.isConnected) {
      if (ledgeEl) {
        keep();
        ledgeEl = null;
        ledgeBank = null;
        slumps = [];
        scarf = null;
        dirty = true;
        balls = balls.filter((ball) => ball.mode !== "ledge");
      }
      if (now < nextLedgeLookup) return;
      nextLedgeLookup = now + 400;
      ledgeEl = document.querySelector(LEDGE_SELECTOR);
      if (!ledgeEl) return;
      ledgePage = window.location.pathname;
      ledgeWidth = 0;
      played = false;
    }
    const rect = ledgeEl.getBoundingClientRect();
    const pageY = rect.top + window.scrollY;
    if (Math.abs(pageY - ledgePageY) > 0.1 || rect.left !== ledgeX) {
      ledgePageY = pageY;
      dirty = true;
    }
    ledgeX = rect.left;
    ledgeY = rect.top;
    ledgeBottom = rect.bottom;
    if (rect.width < 1) {
      ledgeBank = null;
    } else if (!ledgeBank || Math.abs(ledgeBank.width - rect.width) > 1) {
      const texts = textsAbove(ledgeEl);
      const resting = ledgeWidth > 0 ? restingBalls() : null;
      ledgeBank = new SnowBank(
        rect.width,
        ledgeProfile(rect.width),
        0.6,
        drift(rect.width, texts, random(0, 6)),
        Math.min(1, snowedFor / LEDGE_FULL_SECONDS),
      );
      ledgeJolt = new Jolt(ledgeBank.heights.length);
      ledgeWas = null;
      slumps = [];
      scarf = null;
      dirty = true;
      balls = balls.filter((ball) => ball.mode !== "ledge");
      ledgeWidth = rect.width;
      if (resting) {
        setOut(resting);
        return;
      }
      const kept = keptScene(ledgePage);
      // It has been snowing on them in the meantime.
      if (kept) setOut(kept.balls, kept.secondsAway / CAP_SECONDS);
      else setOut(starters(rect.width, texts));
    }
  };

  /**
   * Scrolling moves the ledge through the snow on the ground. Column by column,
   * wherever the two meet, the ground gives way, powder flies and whatever
   * stands on the ledge is tossed, as hard as the page is scrolled.
   */
  const stepImpact = (elapsed: number, dt: number) => {
    const before = ledgeWas;
    const after = height - ledgeY;
    ledgeWas = ledgeBank ? after : null;
    groundJolt.step(dt);
    ledgeJolt.step(dt);
    if (!ledgeBank || before === null || elapsed <= 0) return;
    if (after < -LEDGE_ROOM || after > height) return;
    if (Math.abs(after - before) > SCROLL_JUMP) return;
    const speed = Math.abs(after - before) / elapsed;
    // Rises fast at first, so an unhurried scroll is felt too.
    const force = Math.sqrt(Math.min(1, speed / FULL_IMPACT));
    const first = Math.max(0, Math.ceil(ledgeX / CELL));
    const last = Math.min(
      ground.heights.length - 1,
      Math.floor((ledgeX + ledgeBank.width) / CELL),
    );
    let met = false;
    for (let i = first; i <= last; i++) {
      const depth = ground.heights[i];
      // Snow makes way for the ledge while it is in there.
      if (after > 0 && after < depth) {
        groundJolt.hold(i, Math.min(8, Math.min(depth - after, after) * 0.7));
      }
      const x = i * CELL;
      const along = x - ledgeX;
      const way = meeting(before, after, depth, ledgeBank.heightAt(along));
      if (way === 0) continue;
      met = true;
      groundJolt.kick(i, way * (30 + 260 * force));
      ledgeJolt.kick(Math.round(along / CELL), way * (20 + 190 * force));
      if (Math.random() < 0.7 * force) spray(x, height - depth, force);
      if (Math.random() < 0.025 * force) {
        ground.dent(x, random(12, 28), 0.45 * force);
      }
      for (const ball of balls) {
        if (ball.mode !== "ledge" || ball.below) continue;
        if (Math.abs(ball.x - along) > CELL / 2) continue;
        toss(ball, force);
      }
    }
    if (met) wakeGround();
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

  /** Fine grains, and now and then a soft puff that hangs behind them. */
  const spray = (x: number, y: number, force: number) => {
    const outwards = ((x - width / 2) / width) * 260 * force;
    if (mist.length < 44 && Math.random() < 0.7) {
      mist.push({
        x,
        y: y - random(0, 6),
        vx: outwards * 0.4 + random(-20, 20),
        vy: -random(20, 40 + 70 * force),
        r: random(7, 12 + 10 * force),
        life: 1,
      });
    }
    for (let i = 0; i < 1 + 2 * force && powder.length < 260; i++) {
      // Mostly low and slow, with a few thrown high.
      const kick = Math.random() ** 2;
      powder.push({
        x: x + random(-4, 4),
        y: y - random(0, 4),
        vx: outwards + random(-60, 60) * (0.5 + kick),
        vy: -(50 + kick * 330) * (0.4 + 0.6 * force) - random(0, 40),
        r: random(0.45, 1.5),
        life: random(0.4, 0.95),
      });
    }
  };

  /** What stands on the ledge, each ball after the one it stands on. */
  const restingBalls = (): RestingBall[] => {
    const order = balls.filter((ball) => ball.mode === "ledge" && !ball.below);
    for (const ball of order) {
      // Grows as it goes: whatever stands on this one is looked at later.
      const upper = above(ball);
      if (upper) order.push(upper);
    }
    return order.map(({ x, r, rot, seed, cap, below, lean }) => ({
      at: clamp(x / ledgeWidth, 0, 1),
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
      placed.push({
        mode: "ledge",
        x: at * ledgeWidth,
        y: -r,
        vx: 0,
        vy: 0,
        r,
        rot,
        seed,
        below,
        lean: { angle, spin: 0, rest },
        gap: below ? (r + below.r) * SEATED : 0,
        // Already dressed: it has been standing here all along.
        headFor: below && isTop ? 1 : 0,
        alarm: 0,
        flail: 0,
        cap: Math.min(1, cap + extraCap),
        hop: 0,
        hopSpeed: 0,
      });
    }
    balls.push(...placed);
    wake();
  };

  const keep = () => {
    if (played && ledgeWidth > 0) keepScene(ledgePage, restingBalls());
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

  /** Breaks balls up, lowest first, into a heap where the lowest one stood. */
  const crumble = (falling: Ball[], share: number) => {
    let area = 0;
    for (const ball of falling) {
      area += areaOf(ball.r) * share;
      remove(ball);
    }
    slumps.push(new Slump(falling, area));
  };

  const shatterOnLedge = (ball: Ball) => {
    puff(ball.x, ledgeY - 6, 14);
    ball.x -= ledgeX;
    ball.y = -ball.r;
    crumble([ball], 0.6);
  };

  /** A snowman that loses its head loses its scarf. */
  const dropScarf = (head: Ball) => {
    if (head.headFor < 0.25) return;
    scarf = {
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
    extra.x -= ledgeX;
    extra.y -= ledgeY;
    const column = [extra];
    for (let ball: Ball | null = top; ball; ball = ball.below) {
      column.unshift(ball);
    }
    for (const ball of column) {
      puff(ledgeX + ball.x, ledgeY + ball.y, 9, 0, 1.2);
    }
    crumble(column, 0.7);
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
      crumble([ball], 0.7);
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
  const landOnLedge = (ball: Ball, x: number) => {
    const force = thump(ball.r, ball.vy);
    ledgeBank?.dent(x, ball.r * (1 + force * 0.6), 0.3 + 0.6 * force);
    puff(ball.x, ledgeY - 3, Math.round(3 + 16 * force), 0, 0.5 + 0.7 * force);
    for (const other of balls) {
      if (other.mode !== "ledge" || !other.below) continue;
      const away = other.x - x;
      const near = 1 - Math.abs(away) / THUMP_REACH;
      if (near > 0) other.lean.spin += Math.sign(away || 1) * near * force * 3.5;
    }
    ball.mode = "ledge";
    ball.x = x;
    ball.y = -ball.r;
    ball.vx *= 0.35 + 0.4 * heft(ball.r);
    ball.vy = 0;
  };

  /** Snow gathers on a ball that is left alone and falls off one that isn't. */
  const stepCap = (ball: Ball, dt: number) => {
    const shaken =
      ball.mode !== "ledge" ||
      Math.abs(ball.vx) > 25 ||
      Math.abs(ball.lean.spin) > 1.2;
    if (!shaken) {
      ball.cap = Math.min(1, ball.cap + dt / CAP_SECONDS);
      return;
    }
    if (ball.cap > 0.15) {
      const onLedge = ball.mode === "ledge";
      const x = ball.x + (onLedge ? ledgeX : 0);
      const y = ball.y + (onLedge ? ledgeY : 0);
      puff(x, y - ball.r, Math.round(3 + 8 * ball.cap), ball.vx, 0.5);
    }
    ball.cap = 0;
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
        landOnLedge(ball, x);
        return;
      }
    }

    if (ball.x < -80 || ball.x > width + 80) {
      remove(ball);
    } else if (ball.y + ball.r * 0.5 > height - ground.heightAt(ball.x)) {
      ground.heap(ball.x, Math.min(500, areaOf(ball.r) * 0.35));
      wakeGround();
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
    ball.vx *= Math.exp(-dt * rollingDrag(ball.r));
    if (Math.abs(ball.vx) < 4) ball.vx = 0;
    if (Math.abs(dx) > 0.1) {
      const reach = ball.r * 0.5;
      const swept = bank.sweep(ball.x - reach, ball.x + reach, 0.7);
      grow(ball, Math.min(swept, Math.abs(dx) * PICK_UP));
    }
    // It sits in a hollow, so a deep drift never swallows it.
    const hollow = ball.r * 1.4;
    bank.carve(
      ball.x - hollow,
      ball.x + hollow,
      ball.r * 0.45,
      1 - Math.exp(-dt * 14),
    );
    if (ball.hopSpeed !== 0 || ball.hop > 0) {
      ball.hopSpeed -= GRAVITY * dt;
      ball.hop += ball.hopSpeed * dt;
      if (ball.hop <= 0) {
        // Snow swallows most of the fall.
        const back = -ball.hopSpeed * 0.28;
        ball.hop = 0;
        ball.hopSpeed = back > 45 ? back : 0;
        if (back > 45) puff(ledgeX + ball.x, ledgeY - 3, 4, 0, 0.45);
      }
    }
    ball.y = -ball.r * 0.94 - bank.heightAt(ball.x) * 0.25 - ball.hop;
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

  const distanceTo = (ball: Ball, x: number, y: number) => {
    const onLedge = ball.mode === "ledge";
    return Math.hypot(
      ball.x + (onLedge ? ledgeX : 0) - x,
      ball.y + (onLedge ? ledgeY : 0) - y,
    );
  };

  const ballAt = (x: number, y: number) =>
    balls.findLast((ball) => distanceTo(ball, x, y) < ball.r + 2);

  /**
   * Fingers are blunt: a near miss still grabs the closest ball, except over
   * a link or below the ledge, where the tap was meant for the page.
   */
  const ballNearTouch = (x: number, y: number, target: EventTarget | null) => {
    const exact = ballAt(x, y);
    if (exact || y > ledgeY + 4) return exact;
    if (target instanceof Element && target.closest("a, button, summary")) {
      return undefined;
    }
    return balls
      .filter((ball) => distanceTo(ball, x, y) < Math.max(TOUCH_RADIUS, ball.r + 6))
      .sort((a, b) => distanceTo(a, x, y) - distanceTo(b, x, y))[0];
  };

  const stopRolling = () => {
    touchRolling = false;
    delete root.dataset.snowRolling;
  };

  const setCursor = (cursor: "grab" | "grabbing" | null) => {
    if (cursor === (root.dataset.snowCursor ?? null)) return;
    if (cursor) root.dataset.snowCursor = cursor;
    else delete root.dataset.snowCursor;
  };

  const sweepGround = (
    fromX: number,
    x: number,
    y: number,
    touch: boolean,
  ) => {
    const surface = height - ground.heightAt(x);
    if (y < surface - (touch ? 12 : 3)) return;
    wakeGround();
    const reach = 10;
    // Digs as deep as the pointer is, rather than clearing a whole dune.
    const area = ground.carve(
      Math.min(fromX, x) - reach,
      Math.max(fromX, x) + reach,
      Math.max(0, height - y - 6),
    );
    puff(x, Math.min(y, height - 4), Math.min(12, area / 25), pointerVx);
  };

  const pushLedge = (
    fromX: number,
    x: number,
    y: number,
    touch: boolean,
  ) => {
    if (!ledgeBank) return;
    const from = fromX - ledgeX;
    const to = x - ledgeX;
    const depth = y - ledgeY;
    const snowTop = ledgeBank.heightAt(to) + 5;
    const reachUp = touchRolling ? TOUCH_STRAY : Math.max(touch ? 26 : 12, snowTop);
    const reachDown = touchRolling ? TOUCH_STRAY : touch ? 16 : 9;
    const dir = Math.sign(to - from);
    if (dir === 0 || depth < -reachUp || depth > reachDown) {
      packed = 0;
      return;
    }
    wake();
    played = true;
    if (touch && !touchRolling) {
      touchRolling = true;
      // A slow roll must not turn into a text selection.
      root.dataset.snowRolling = "";
    }
    if (scarf && scarf.x > Math.min(from, to) - 8 && scarf.x < Math.max(from, to) + 8) {
      scarf.x = to + dir * 8;
    }
    if (dir !== packedDir) {
      packedDir = dir;
      packed = 0;
    }
    const swept = ledgeBank.sweep(
      Math.min(from, to) - 5,
      Math.max(from, to) + 5,
      0.96,
    );
    // What a ball can't pick up from a deep drift flies off as powder.
    const area = Math.min(swept, (Math.abs(to - from) + 5) * PICK_UP);
    if (swept > 12) {
      puff(x, ledgeY - 4, Math.min(9, swept / 18), pointerVx, 0.7);
    }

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
      ball.vx = clamp(pointerVx * (0.85 - 0.25 * heft(ball.r)), -700, 700);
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
        alarm: 0,
        flail: 0,
        cap: 0,
        hop: 0,
        hopSpeed: 0,
      });
      packed = 0;
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    const { clientX: x, clientY: y } = event;
    const now = performance.now();
    const touch = event.pointerType === "touch";
    // A mouse may have left the window and come back somewhere else. A finger
    // is in one stroke from touch to lift, however slowly it moves.
    const joined = pointer && (touch || now - pointer.t < 120);
    const from = joined && pointer ? pointer : { x, y, t: now };
    const dt = Math.max(4, now - from.t) / 1000;
    pointerVx += ((x - from.x) / dt - pointerVx) * 0.4;
    pointerVy += ((y - from.y) / dt - pointerVy) * 0.4;
    pointer = { x, y, t: now };
    if (held) return;
    sweepGround(from.x, x, y, touch);
    pushLedge(from.x, x, y, touch);
    if (event.pointerType === "mouse") {
      setCursor(ballAt(x, y) ? "grab" : null);
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    swallowClick = false;
    stopRolling();
    if (!event.isPrimary || event.button !== 0) return;
    const { clientX: x, clientY: y } = event;
    pointer = { x, y, t: performance.now() };
    pointerVx = 0;
    pointerVy = 0;
    const touch = event.pointerType === "touch";
    const ball = touch ? ballNearTouch(x, y, event.target) : ballAt(x, y);
    if (!ball) return;
    wake();
    event.preventDefault();
    event.stopPropagation();
    played = true;
    dropAbove(ball);
    toAir(ball);
    ball.mode = "held";
    held = ball;
    grabX = ball.x - x;
    grabY = ball.y - y;
    lift = 0;
    liftTo = touch ? ball.r + 24 : 0;
    swallowClick = true;
    setCursor("grabbing");
    // `immediate`, so that a press without any movement is also let go.
    holding = new PanSession(
      event,
      { onSessionEnd: (_, info) => letGo(info.velocity) } as PanHandlers,
      { immediate: true },
    );
  };

  /** The ball leaves the hand at the speed the hand was moving. */
  const letGo = (velocity: PanInfo["velocity"]) => {
    holding = null;
    if (!held) return;
    wake();
    // Held still before letting go: the last movement is old news.
    const still = !pointer || performance.now() - pointer.t > 80;
    held.mode = "air";
    const share = still ? 0 : throwShare(held.r);
    held.vx = clamp(velocity.x, -1600, 1600) * share;
    held.vy = clamp(velocity.y, -1400, 1400) * share;
    held = null;
    setCursor(null);
  };

  /** While a ball is in the hand, the page underneath must not react. */
  const blockWhileHeld = (event: Event) => {
    if (held) event.preventDefault();
  };
  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (held || ballNearTouch(touch.clientX, touch.clientY, event.target)) {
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
  const stepFlake = (
    flake: Flake,
    wind: number,
    gusts: Gust[],
    dt: number,
  ) => {
    const wasBeside = !overLedge(flake.x);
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
    if (flake.x < -6) flake.x += width + 12;
    else if (flake.x > width + 6) flake.x -= width + 12;
    if (flake.y > height + 4) {
      Object.assign(flake, makeFlake(-4));
      return;
    }

    // It lands on a snowball that is in the way.
    const hit = balls.find(
      (ball) =>
        ball.mode === "ledge" &&
        Math.hypot(ball.x + ledgeX - flake.x, ball.y + ledgeY - flake.y) <
          ball.r,
    );
    if (hit) {
      hit.cap = Math.min(1, hit.cap + 0.05);
      Object.assign(flake, makeFlake(-random(4, height * 0.6)));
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

  const stepScarf = (dt: number) => {
    if (!scarf || !ledgeBank) return;
    scarf.age += dt;
    if (scarf.age > SCARF_SECONDS || scarf.x < 0 || scarf.x > ledgeBank.width) {
      scarf = null;
      dirty = true;
      return;
    }
    // On thin snow it lies on the ledge itself, carrot and all.
    const surface = Math.min(
      -ledgeBank.heightAt(scarf.x) - scarf.r * 0.12,
      -scarf.r * 0.62,
    );
    scarf.vy += 1100 * dt;
    scarf.y += scarf.vy * dt;
    if (scarf.y < surface) return;
    scarf.y = surface;
    scarf.vy = 0;
  };

  /** What is moving fast enough to stir the falling snow. */
  const findGusts = (now: number): Gust[] => {
    const gusts: Gust[] = [];
    if (pointer && now - pointer.t < 60) {
      const { x, y } = pointer;
      gusts.push({ x, y, vx: pointerVx, vy: pointerVy, reach: 120 });
    }
    for (const { mode, x, y, vx, vy, r } of balls) {
      if (mode === "air") gusts.push({ x, y, vx, vy, reach: r + 60 });
    }
    return gusts.filter(({ vx, vy }) => Math.hypot(vx, vy) > STIRS_FROM);
  };

  const isBallMoving = (ball: Ball) => {
    if (ball.mode !== "ledge" || ball.vx !== 0) return true;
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

  const isLively = (now: number) =>
    now < awakeUntil ||
    powder.length > 0 ||
    mist.length > 0 ||
    slumps.length > 0 ||
    groundJolt.active ||
    ledgeJolt.active ||
    (scarf !== null && scarf.vy !== 0) ||
    balls.some(isBallMoving);

  /**
   * Once an end of the ledge is full, what keeps falling on it slides off in
   * small slips, drifts down beside the section and builds up the ground.
   */
  const stepSpills = (elapsed: number) => {
    if (ledgeBank && ledgeY > 0 && ledgeY < height) {
      nextSpill -= elapsed;
      if (nextSpill <= 0) {
        nextSpill = random(1.6, 4);
        const onLeft = Math.random() < 0.5;
        const from = onLeft ? 0 : ledgeBank.width - 60;
        if (ledgeBank.isFull(from, from + 60)) spillFrom(onLeft);
      }
    }
    spills = spills.filter((spill) => {
      spill.phase += elapsed * 2;
      const sideways = spill.drift + Math.cos(spill.phase) * 5;
      spill.x = clamp(spill.x + sideways * elapsed, 2, width - 2);
      spill.y += spill.speed * elapsed;
      if (spill.y < height - ground.heightAt(spill.x)) return true;
      ground.settle(spill.x, spill.r * spill.r * 9);
      return false;
    });
  };

  const spillFrom = (onLeft: boolean) => {
    if (!ledgeBank) return;
    const out = onLeft ? -1 : 1;
    const edge = onLeft ? 0 : ledgeBank.width;
    ledgeBank.carve(edge, edge - out * random(18, 34), 3, 0.45);
    wake(500);
    for (let i = 0; i < 9; i++) {
      spills.push({
        // Clear of the section, but still on the screen of a phone.
        x: clamp(ledgeX + edge + out * random(3, 13), 2, width - 2),
        y: ledgeY - random(-14, 8),
        speed: random(45, 85),
        drift: out * random(4, 18),
        phase: random(0, 6),
        r: random(0.9, 2.3),
      });
    }
  };

  const update = (elapsed: number, now: number) => {
    // Flakes drift on through a slow frame; the physics takes small steps.
    const dt = Math.min(elapsed, 1 / 30);
    layout();
    findLedge(now);
    snowedFor += elapsed;
    ground.step(elapsed, REGROW_SECONDS, GROUND_FULL_SECONDS);
    ledgeBank?.step(elapsed, REGROW_SECONDS, LEDGE_FULL_SECONDS);
    stepSpills(elapsed);
    stepImpact(elapsed, dt);

    // A slow breeze that keeps changing its mind.
    const seconds = now / 1000;
    const wind = Math.sin(seconds / 11) * 13 + Math.sin(seconds / 4.3) * 5;
    gusting = false;
    const gusts = findGusts(now);
    for (const flake of flakes) stepFlake(flake, wind, gusts, elapsed);

    if (held && pointer) {
      // In the hand it is the pointer: no easing, no lag. Only the lift that
      // brings it out from under a fingertip eases in.
      lift += (liftTo - lift) * (1 - Math.exp(-dt * 20));
      held.x = pointer.x + grabX;
      held.y = pointer.y + grabY - lift;
    }
    for (const ball of [...balls]) {
      if (ball.mode === "air" && balls.includes(ball)) stepAir(ball, dt);
      else if (ball.mode === "ledge" && ledgeBank) {
        stepOnLedge(ball, ledgeBank, dt);
      }
      stepCap(ball, elapsed);
    }
    collide();
    for (const slump of slumps) {
      ledgeBank?.heap(slump.x, slump.step(dt), slump.spread);
      // The heap keeps settling for a moment after the last piece is down.
      if (slump.done) wake();
    }
    slumps = slumps.filter((slump) => !slump.done);
    stepScarf(elapsed);
    const ledgeInView = ledgeY > -LEDGE_ROOM && ledgeY < height + LEDGE_ROOM;
    listenForTouch(
      balls.some((ball) => ball.mode !== "ledge" || ledgeInView),
    );

    mist = mist.filter((puff) => {
      puff.life -= dt * 1.3;
      // The air stops it almost at once, and then it only spreads.
      const slower = Math.exp(-dt * 3);
      puff.vx *= slower;
      puff.vy *= slower;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.r += dt * 16;
      return puff.life > 0;
    });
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
    // Well off screen: nothing to paint.
    if (ledgeY < -220 || ledgeY - LEDGE_ROOM > height + 200) return;
    ledgeCtx.translate(ledgeX - left, LEDGE_ROOM);
    // Behind the bank, so the growing heap swallows the pieces.
    for (const slump of slumps) {
      slump.pieces.forEach((piece, i) =>
        drawPiece(ledgeCtx, piece, slump.shapeOf(i), paints),
      );
    }
    drawBank(ledgeCtx, ledgeBank, paints, 2, ledgeJolt.offsets);

    if (scarf) {
      const fade = clamp(SCARF_SECONDS - scarf.age, 0, 1);
      drawFallenScarf(ledgeCtx, scarf, fade, paints);
    }

    const onLedge = balls.filter((ball) => ball.mode === "ledge");
    // From the ground up, so a ball hides the snow it rests on.
    onLedge.sort((a, b) => b.y - a.y);
    const heads = onLedge.filter((ball) => ball.headFor > 0.25);
    for (const head of heads) {
      const body = head.below;
      if (!body) continue;
      const { alarm, flail } = head;
      drawArms(ledgeCtx, body, pop(head.headFor), alarm, flail, paints);
    }
    for (const ball of onLedge) {
      drawBall(ledgeCtx, ball, paints);
      drawCap(ledgeCtx, ball, ball.cap, paints);
    }
    for (const head of heads) {
      const body = head.below;
      if (!body) continue;
      const tilt = head.lean.angle * 1.4;
      drawScarf(ledgeCtx, head, body, tilt, pop(head.headFor), paints);
      drawFace(ledgeCtx, head, tilt, pop(head.headFor), head.alarm, paints);
    }
  };

  /** 0 to 1 with a small overshoot, starting a quarter second after stacking. */
  const pop = (seconds: number) => {
    const t = clamp((seconds - 0.25) / 0.35, 0, 1) - 1;
    return 1 + 2.7 * t ** 3 + 1.7 * t ** 2;
  };

  const drawFlakes = () => {
    const dpr = resizeCanvas(canvases.back, width, height);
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
    backCtx.fillStyle = paints.powder;
    for (const { x, y, r } of spills) {
      backCtx.beginPath();
      backCtx.arc(x, y, r, 0, Math.PI * 2);
      backCtx.fill();
    }
  };

  const drawFront = () => {
    const dpr = resizeCanvas(canvases.front, width, height);
    frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    frontCtx.clearRect(0, 0, width, height);
    // Behind the ground, so it rises out of the snow.
    for (const { x, y, r, life } of mist) {
      frontCtx.globalAlpha = life * 0.32;
      // Low and wide: a haze along the ground rather than round clouds.
      frontCtx.drawImage(paints.mist, x - r * 2.4, y - r, r * 4.8, r * 2);
    }
    frontCtx.globalAlpha = 1;
    frontCtx.save();
    frontCtx.translate(0, height);
    drawBank(frontCtx, ground, paints, 0, groundJolt.offsets);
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
    const elapsed = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    const isDark = root.classList.contains("dark");
    if (isDark !== dark) {
      dark = isDark;
      paints = makePaints(dark);
      dirty = true;
    }
    update(elapsed, now);
    // Two of the layers cover the whole screen, so each is repainted only when
    // it has something new to show.
    if (dirty || gusting || now - lastFlakes > FLAKE_REPAINT_MS) {
      drawFlakes();
      lastFlakes = now;
    }
    const lively = isLively(now);
    const frontBusy =
      now < groundUntil ||
      groundJolt.active ||
      powder.length > 0 ||
      mist.length > 0 ||
      balls.some((ball) => ball.mode !== "ledge");
    const rested = dirty || now - lastRepaint > IDLE_REPAINT_MS;
    if (rested) lastRepaint = now;
    if (lively || rested) drawLedge();
    // Once more after it calms down, so nothing is left behind on it.
    if (frontBusy || frontWasBusy || rested) drawFront();
    frontWasBusy = frontBusy;
    dirty = wasLively && !lively;
    wasLively = lively;
    if (lively || gusting) {
      frame = requestAnimationFrame(tick);
    } else {
      idleTimer = window.setTimeout(() => {
        idleTimer = 0;
        frame = requestAnimationFrame(tick);
      }, IDLE_DELAY_MS);
    }
  };

  /**
   * Only a listener that may block can stop a touch from scrolling, and it
   * makes the browser wait for us on every touch, so it's there only while
   * there is a ball in view to pick up.
   */
  let touchAbort: AbortController | null = null;
  const listenForTouch = (needed: boolean) => {
    if (needed === (touchAbort !== null)) return;
    if (!needed) {
      touchAbort?.abort();
      touchAbort = null;
      return;
    }
    touchAbort = new AbortController();
    window.addEventListener("touchstart", onTouchStart, {
      capture: true,
      passive: false,
      signal: touchAbort.signal,
    });
  };

  const abort = new AbortController();
  const { signal } = abort;
  const capture = { capture: true, signal };
  window.addEventListener("pointermove", onPointerMove, {
    passive: true,
    signal,
  });
  window.addEventListener("pointerdown", onPointerDown, capture);
  window.addEventListener("pointerup", stopRolling, capture);
  window.addEventListener("pointercancel", stopRolling, capture);
  window.addEventListener("click", onClick, capture);
  window.addEventListener("mousedown", blockWhileHeld, capture);
  window.addEventListener("dragstart", blockWhileHeld, capture);
  window.addEventListener(
    "scroll",
    () => {
      dirty = true;
    },
    { passive: true, signal },
  );
  // The last chances to save before a reload, or a phone closing the page.
  window.addEventListener("pagehide", keep, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState === "hidden") keep();
    },
    { signal },
  );
  // Sideways swipes roll snow; vertical ones still scroll (globals.css). A
  // zoomed-in page needs them back, to be able to move sideways at all.
  const reserveSwipes = () => {
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
    if (zoomed) delete root.dataset.snowing;
    else root.dataset.snowing = "";
  };
  reserveSwipes();
  window.visualViewport?.addEventListener("resize", reserveSwipes, { signal });
  frame = requestAnimationFrame(tick);

  return () => {
    keep();
    cancelAnimationFrame(frame);
    window.clearTimeout(idleTimer);
    abort.abort();
    holding?.end();
    listenForTouch(false);
    setCursor(null);
    stopRolling();
    delete root.dataset.snowing;
  };
}
