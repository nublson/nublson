import type { Remain } from "./remains";
import { CELL, type SnowBank } from "./bank";
import { findHills, type Hill } from "./hills";
import type { Piece, PieceShape } from "./slump";

type Ctx = CanvasRenderingContext2D;
type Round = { x: number; y: number; r: number };

export interface Paints {
  /** Snow in full light. */
  snow: string;
  /** The side turned away from the light: one flat tone, like cut paper. */
  shade: string;
  /** Outline that lifts white snow off the light theme's near-white page. */
  edge: string | null;
  /** Dark specks over all the snow. */
  grain: CanvasPattern | null;
  /** Dense lit specks, which break up the edge between light and shade. */
  dust: CanvasPattern | null;
  flake: string;
  powder: string;
  /** A soft puff of powder too fine to see as grains. */
  mist: HTMLCanvasElement;
  crack: string;
  coal: string;
  carrot: string;
  scarf: string;
  scarfShade: string;
  twig: string;
  /** An eye that has fallen off: light enough to be seen off the snow. */
  stone: string;
}

/**
 * A tile of fine speckles that keeps large snow areas from looking flat. Made
 * at the screen's own density, so it is never stretched and blurred.
 */
function makeGrain(
  color: string,
  count: number,
  density: number,
): CanvasPattern | null {
  const scale = Math.max(2, density);
  const size = Math.round(128 * scale);
  const speck = 0.65 * scale;
  const tile = document.createElement("canvas");
  tile.width = tile.height = size;
  const ctx = tile.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = 0.2 + Math.random() * 0.6;
    ctx.fillRect(Math.random() * size, Math.random() * size, speck, speck);
  }
  const pattern = ctx.createPattern(tile, "repeat");
  pattern?.setTransform(new DOMMatrix().scale(1 / scale));
  return pattern;
}

function makeMist(rgb: string): HTMLCanvasElement {
  const puff = document.createElement("canvas");
  puff.width = puff.height = 64;
  const ctx = puff.getContext("2d");
  if (!ctx) return puff;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, `rgba(${rgb}, 0.5)`);
  gradient.addColorStop(0.5, `rgba(${rgb}, 0.2)`);
  gradient.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return puff;
}

export function makePaints(dark: boolean, density: number): Paints {
  const shared = {
    coal: "#2a2a2a",
    carrot: "#e07a3f",
    scarf: "#c8453b",
    scarfShade: "#a93830",
  };
  return dark
    ? {
        ...shared,
        snow: "#ececea",
        shade: "#d3d3d4",
        edge: null,
        grain: makeGrain("#a9a9ab", 5200, density),
        dust: makeGrain("#ececea", 15000, density),
        flake: "#ffffff",
        powder: "#f2f2f2",
        mist: makeMist("232, 232, 232"),
        crack: "#a8a8a8",
        twig: "#6b6460",
        stone: "#5f6166",
      }
    : {
        ...shared,
        snow: "#ffffff",
        shade: "#e1e3e7",
        edge: "#c9ccd1",
        grain: makeGrain("#b9bdc4", 4200, density),
        dust: makeGrain("#ffffff", 15000, density),
        flake: "#a9aeb6",
        powder: "#c3c7ce",
        mist: makeMist("188, 193, 201"),
        crack: "#b3b8bf",
        twig: "#7a716b",
        stone: "#2a2a2a",
      };
}

/** The surface as it is drawn: pushed about by a jolt, and without corners. */
function surfaceOf(heights: Float32Array, offsets?: Float32Array) {
  let line = heights.map((h, i) =>
    // Thin snow has little to give.
    Math.max(0, h + (offsets?.[i] ?? 0) * Math.min(1, h / 8)),
  );
  for (let pass = 0; pass < 5; pass++) {
    const from = line;
    line = from.map((h, i) => {
      // Bare patches stay bare, right up to their edge.
      if (heights[i] < 0.4) return 0;
      return ((from[i - 1] ?? h) + 2 * h + (from[i + 1] ?? h)) / 4;
    });
  }
  return line;
}

/** The most a step along the edge of the light covers, in px. */
const LIT_STEP = 3;
/** The grainy band along that edge, at its widest. */
const WIDEST_DUST = 9;

/** The height at any point along the line, also between two columns. */
function heightBetween(line: Float32Array, column: number) {
  const i = Math.floor(column);
  const next = line[i + 1] ?? line[i];
  return line[i] + (next - line[i]) * (column - i);
}

/**
 * The lit side of a hill. Its lower edge leaves the crest with a rounded nose,
 * sweeps back down through the snow, and runs out in the dip (or, on the first
 * hill, down at the floor).
 */
function litSide(line: Float32Array, hill: Hill, isFirst: boolean) {
  const { from, crest, strength } = hill;
  const lit = new Path2D();
  const edge = new Path2D();
  lit.moveTo(from * CELL, isFirst ? 8 : -line[from] - 6);
  // Reaches above the surface; the snow's own outline trims it.
  for (let i = from; i <= crest; i++) lit.lineTo(i * CELL, -line[i] - 6);
  const breadth = (crest - from) * CELL;
  const nose = Math.min(breadth * 0.22, line[crest] * 0.75) * strength;
  // Hills on the ground are many times wider than the ledge's: a fixed number
  // of steps would show as corners there.
  const steps = Math.max(28, Math.ceil(breadth / LIT_STEP));
  for (let n = 0; n <= steps; n++) {
    const t = n / steps;
    const column = crest - (crest - from) * t;
    // Swells out below the crest and eases back in, without a kink.
    const swell = Math.PI * Math.min(1, t * 1.6);
    const bulge = 0.77 * Math.sin(swell) * (1 + Math.cos(swell));
    const x = column * CELL + nose * bulge;
    const eased = t ** 0.85;
    const depth = isFirst
      ? Math.min(1.2, eased * 1.75)
      : 0.74 * Math.sin(Math.PI * eased ** 0.8);
    const y = -heightBetween(line, column) * (1 - depth * strength);
    lit.lineTo(x, y);
    if (n === 0) edge.moveTo(x, y);
    else edge.lineTo(x, y);
  }
  lit.closePath();
  return { lit, edge };
}

/** Paints the bank with its floor at y = 0, hanging `overhang` px below it. */
export function drawBank(
  ctx: Ctx,
  bank: SnowBank,
  paints: Paints,
  overhang: number,
  offsets?: Float32Array,
) {
  const { width } = bank;
  const heights = surfaceOf(bank.heights, offsets);
  const lastIndex = heights.length - 1;
  const xAt = (i: number) => Math.min(i * CELL, width);
  const top = heights.reduce((a, b) => Math.max(a, b), 0) + 10;

  // Each unbroken run of snow is its own shape, so cleared gaps stay clear.
  for (let i = 0; i <= lastIndex; i++) {
    if (heights[i] < 0.4) continue;
    const start = i;
    while (i < lastIndex && heights[i + 1] >= 0.4) i++;
    const end = i;
    if (end === start) continue;

    const surface = new Path2D();
    surface.moveTo(xAt(start), 0);
    for (let j = start; j < end; j++) {
      const x = xAt(j);
      const midX = (x + xAt(j + 1)) / 2;
      const midY = -(heights[j] + heights[j + 1]) / 2;
      surface.quadraticCurveTo(x, -heights[j], midX, midY);
    }
    surface.lineTo(xAt(end), -heights[end]);
    surface.lineTo(xAt(end), 0);

    const body = new Path2D(surface);
    for (let j = end; j >= start; j--) {
      const drip = 0.6 + 0.4 * Math.sin(j / 7);
      body.lineTo(xAt(j), Math.min(overhang, heights[j] * 0.3) * drip);
    }
    body.closePath();

    const left = xAt(start);
    const span = xAt(end) - left;
    ctx.fillStyle = paints.shade;
    ctx.fill(body);
    ctx.save();
    ctx.clip(body);
    // Grain belongs to the shade; the light all but washes it out.
    const speckle = (strength: number) => {
      if (!paints.grain) return;
      ctx.globalAlpha = strength;
      ctx.fillStyle = paints.grain;
      ctx.fillRect(left, -top, span, top + 10);
      ctx.globalAlpha = 1;
    };
    speckle(0.6);
    for (const [n, hill] of findHills(heights, start, end).entries()) {
      const isFirst = n === 0 && hill.from - start < 4;
      const { lit, edge } = litSide(heights, hill, isFirst);
      ctx.fillStyle = paints.snow;
      ctx.fill(lit);
      if (!paints.dust) continue;
      ctx.strokeStyle = paints.dust;
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.min(WIDEST_DUST, 3 + heights[hill.crest] * 0.22);
      ctx.stroke(edge);
    }
    speckle(0.12);
    ctx.restore();
    if (paints.edge) {
      ctx.strokeStyle = paints.edge;
      ctx.lineWidth = 1;
      ctx.stroke(surface);
    }
  }
}

export function drawBall(
  ctx: Ctx,
  ball: Round & { rot: number; seed: number },
  paints: Paints,
  lumps = 0.035,
) {
  const { x, y, r, rot, seed } = ball;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  // A slightly lumpy circle, different for every ball.
  const points = 10;
  const at = (i: number) => {
    const n = ((i % points) + points) % points;
    const lump = 1 + Math.sin(seed * 0.37 + n * 2.4) * lumps;
    const angle = (n / points) * Math.PI * 2;
    return [Math.cos(angle) * r * lump, Math.sin(angle) * r * lump] as const;
  };
  const shape = new Path2D();
  for (let i = 0; i <= points; i++) {
    const [ax, ay] = at(i);
    const [bx, by] = at(i + 1);
    const midX = (ax + bx) / 2;
    const midY = (ay + by) / 2;
    if (i === 0) shape.moveTo(midX, midY);
    else shape.quadraticCurveTo(ax * 1.05, ay * 1.05, midX, midY);
  }
  shape.closePath();

  ctx.save();
  ctx.clip(shape);
  // The light stays where it is while the ball turns under it.
  ctx.rotate(-rot);
  ctx.fillStyle = paints.shade;
  ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
  const lit = new Path2D();
  lit.arc(-r * 0.42, -r * 0.34, r * 1.02, 0, Math.PI * 2);
  ctx.fillStyle = paints.snow;
  ctx.fill(lit);
  if (paints.dust) {
    ctx.strokeStyle = paints.dust;
    ctx.lineWidth = r * 0.22;
    ctx.stroke(lit);
  }
  ctx.rotate(rot);
  if (paints.grain) {
    // Enough to see it roll.
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = paints.grain;
    ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  if (paints.edge) {
    ctx.strokeStyle = paints.edge;
    ctx.lineWidth = 1;
    ctx.stroke(shape);
  }
  ctx.restore();
}

/** A ball breaking up: cracks open across it, then it flattens. */
export function drawPiece(
  ctx: Ctx,
  piece: Piece,
  shape: PieceShape,
  paints: Paints,
) {
  const { r, rot, seed } = piece;
  ctx.save();
  ctx.translate(shape.x, shape.y);
  ctx.scale(shape.scaleX, shape.scaleY);
  drawBall(ctx, { x: 0, y: 0, r, rot, seed }, paints);
  ctx.rotate(seed % 3);
  ctx.strokeStyle = paints.crack;
  ctx.lineWidth = Math.max(0.8, r * 0.07);
  ctx.lineJoin = "round";
  const reach = r * 0.85 * shape.cracked;
  for (const turn of [0, 2.2, 4.1]) {
    ctx.save();
    ctx.rotate(turn);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(reach * 0.4, r * 0.12);
    ctx.lineTo(reach * 0.65, -r * 0.08);
    ctx.lineTo(reach, r * 0.05);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Something a snowman wore, on its own, drawn around its middle. */
export function drawRemain(
  ctx: Ctx,
  { part, size, rot }: Pick<Remain, "part" | "size" | "rot">,
  x: number,
  y: number,
  paints: Paints,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.lineCap = "round";
  if (part === "eye") {
    ctx.fillStyle = paints.stone;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.5, size * 0.12), 0, Math.PI * 2);
    ctx.fill();
  } else if (part === "carrot") {
    const long = Math.max(4, size * 0.36);
    const thick = Math.max(1.5, size * 0.14);
    ctx.fillStyle = paints.carrot;
    ctx.beginPath();
    ctx.moveTo(-long, 0);
    ctx.lineTo(long * 0.8, -thick);
    ctx.quadraticCurveTo(long * 1.15, 0, long * 0.8, thick);
    ctx.closePath();
    ctx.fill();
  } else if (part === "arm") {
    ctx.strokeStyle = paints.twig;
    ctx.lineWidth = Math.max(1.2, size * 0.12);
    ctx.beginPath();
    ctx.moveTo(-size * 0.5, size * 0.04);
    ctx.lineTo(size * 0.5, -size * 0.04);
    ctx.moveTo(size * 0.2, 0);
    ctx.lineTo(size * 0.42, -size * 0.3);
    ctx.stroke();
  } else {
    ctx.lineWidth = Math.max(3, size * 0.36);
    ctx.strokeStyle = paints.scarfShade;
    ctx.beginPath();
    ctx.moveTo(size * 0.2, 0);
    ctx.quadraticCurveTo(size * 0.5, -size * 0.05, size * 0.72, size * 0.12);
    ctx.stroke();
    ctx.strokeStyle = paints.scarf;
    ctx.beginPath();
    ctx.moveTo(-size * 0.65, size * 0.1);
    ctx.quadraticCurveTo(-size * 0.1, -size * 0.25, size * 0.4, size * 0.05);
    ctx.stroke();
  }
  ctx.restore();
}

/** Fresh snow lying on top of a ball. It stays on top however the ball rolled. */
export function drawCap(
  ctx: Ctx,
  ball: Round & { seed: number },
  cap: number,
  paints: Paints,
) {
  if (cap < 0.05) return;
  const { x, y, r, seed } = ball;
  const spread = 0.55 + 0.55 * cap;
  const thick = r * 0.3 * cap;
  const steps = 12;
  const point = (t: number, radius: number) =>
    [x + Math.sin(t * spread) * radius, y - Math.cos(t * spread) * radius] as const;
  const outer = new Path2D();
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 - 1;
    outer.lineTo(...point(t, r * 1.02 + thick * Math.sqrt(1 - t * t)));
  }
  const shape = new Path2D(outer);
  for (let i = steps - 1; i > 0; i--) {
    const t = (i / steps) * 2 - 1;
    const drip = 0.7 + 0.3 * Math.sin(i * 1.9 + seed);
    // Well inside the ball, whose outline is lumpy, so no gap shows.
    shape.lineTo(...point(t, r * 0.93 - thick * 0.6 * drip * (1 - t * t)));
  }
  shape.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill(shape);
  if (paints.edge) {
    ctx.strokeStyle = paints.edge;
    ctx.lineWidth = 1;
    ctx.lineJoin = "round";
    ctx.stroke(outer);
  }
}

/** `alarm` (0 to 1) throws the arms up, and `flail` is where in a wave they are. */
export function drawArms(
  ctx: Ctx,
  body: Round,
  scale: number,
  alarm: number,
  flail: number,
  paints: Paints,
) {
  const { x, y, r } = body;
  ctx.strokeStyle = paints.twig;
  ctx.lineWidth = Math.max(1.2, r * 0.12);
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    // One up while the other is down, like someone keeping their balance.
    const wave = alarm * (0.25 + 0.6 * Math.sin(flail + side * 1.4));
    ctx.save();
    ctx.translate(x + side * r * 0.6, y);
    ctx.scale(side, 1);
    ctx.rotate(-wave);
    const reach = r * (0.1 + 0.8 * scale);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(reach, -r * 0.55 * scale);
    ctx.moveTo(reach * 0.75, -r * 0.42 * scale);
    ctx.lineTo(reach * 0.8, -r * 0.78 * scale);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawScarf(
  ctx: Ctx,
  head: Round,
  body: Round,
  tilt: number,
  scale: number,
  paints: Paints,
) {
  const half = Math.min(head.r, body.r) * 0.82 * scale;
  const thick = Math.max(3, head.r * 0.42);
  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(tilt);
  ctx.translate(0, head.r * 0.82);
  ctx.lineCap = "round";
  ctx.strokeStyle = paints.scarfShade;
  ctx.lineWidth = thick * 0.95;
  ctx.beginPath();
  ctx.moveTo(half * 0.45, thick * 0.4);
  ctx.lineTo(half * 0.6, thick * 0.4 + body.r * 0.75 * scale);
  ctx.stroke();
  ctx.strokeStyle = paints.scarf;
  ctx.lineWidth = thick;
  ctx.beginPath();
  ctx.moveTo(-half, -thick * 0.15);
  ctx.quadraticCurveTo(0, thick * 0.6, half, -thick * 0.15);
  ctx.stroke();
  ctx.restore();
}

/** `alarm` goes from 0, calm, to 1: wide eyes, worried brows and an "oh no". */
export function drawFace(
  ctx: Ctx,
  head: Round,
  tilt: number,
  scale: number,
  alarm: number,
  paints: Paints,
) {
  const { x, y, r } = head;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.fillStyle = paints.coal;
  ctx.strokeStyle = paints.coal;
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(0.8, r * 0.08);
  const eye = Math.max(0.9, r * 0.1) * (1 + 0.45 * alarm);
  for (const side of [-1, 1]) {
    const eyeX = side * r * 0.34 - r * 0.08;
    const eyeY = -r * 0.22;
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, eye, 0, Math.PI * 2);
    ctx.fill();
    if (alarm < 0.15) continue;
    // Brows raised in the middle.
    const lift = eyeY - eye - r * 0.12;
    ctx.globalAlpha = alarm;
    ctx.beginPath();
    ctx.moveTo(eyeX - side * r * 0.12, lift - r * 0.14 * alarm);
    ctx.lineTo(eyeX + side * r * 0.16, lift + r * 0.04);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const gasp = Math.max(0, (alarm - 0.35) / 0.65);
  if (gasp > 0) {
    ctx.beginPath();
    ctx.ellipse(
      r * 0.02,
      r * 0.42,
      r * (0.05 + 0.07 * gasp),
      r * (0.05 + 0.11 * gasp),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.fillStyle = paints.carrot;
  ctx.beginPath();
  ctx.moveTo(r * 0.02, -r * 0.08);
  ctx.lineTo(-r * 0.68, r * 0.14);
  ctx.lineTo(r * 0.02, r * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
