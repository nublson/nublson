import { CELL, type SnowBank } from "./bank";
import type { Piece, PieceShape } from "./slump";

type Ctx = CanvasRenderingContext2D;
type Round = { x: number; y: number; r: number };

export interface Paints {
  snow: string;
  shade: string;
  /** Outline that lifts white snow off the light theme's near-white page. */
  edge: string | null;
  grain: CanvasPattern | null;
  flake: string;
  powder: string;
  crack: string;
  coal: string;
  carrot: string;
  scarf: string;
  scarfShade: string;
  twig: string;
}

/** A tile of fine speckles that keeps large snow areas from looking flat. */
function makeGrain(color: string): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 96;
  const ctx = tile.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = color;
  for (let i = 0; i < 260; i++) {
    ctx.globalAlpha = 0.15 + Math.random() * 0.35;
    ctx.fillRect(Math.random() * 96, Math.random() * 96, 1, 1);
  }
  return ctx.createPattern(tile, "repeat");
}

export function makePaints(dark: boolean): Paints {
  const shared = {
    coal: "#2a2a2a",
    carrot: "#e07a3f",
    scarf: "#c8453b",
    scarfShade: "#a93830",
  };
  return dark
    ? {
        ...shared,
        snow: "#e9e9e9",
        shade: "#e0e0e0",
        edge: null,
        grain: makeGrain("#b4b4b4"),
        flake: "#ffffff",
        powder: "#f2f2f2",
        crack: "#a8a8a8",
        twig: "#6b6460",
      }
    : {
        ...shared,
        snow: "#ffffff",
        shade: "#f0f1f3",
        edge: "#cfd2d6",
        grain: makeGrain("#c4c8ce"),
        flake: "#a9aeb6",
        powder: "#c9cdd3",
        crack: "#b3b8bf",
        twig: "#7a716b",
      };
}

/** Paints the bank with its floor at y = 0, hanging `overhang` px below it. */
export function drawBank(
  ctx: Ctx,
  bank: SnowBank,
  paints: Paints,
  overhang: number,
) {
  const { heights, width } = bank;
  const lastIndex = heights.length - 1;
  const xAt = (i: number) => Math.min(i * CELL, width);
  const top = Math.max(90, heights.reduce((a, b) => Math.max(a, b), 0) + 10);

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
      surface.quadraticCurveTo(
        x,
        -heights[j],
        (x + xAt(j + 1)) / 2,
        -(heights[j] + heights[j + 1]) / 2,
      );
    }
    surface.lineTo(xAt(end), -heights[end]);
    surface.lineTo(xAt(end), 0);

    const body = new Path2D(surface);
    for (let j = end; j >= start; j--) {
      const drip = 0.6 + 0.4 * Math.sin(j / 7);
      body.lineTo(xAt(j), Math.min(overhang, heights[j] * 0.3) * drip);
    }
    body.closePath();

    ctx.fillStyle = paints.snow;
    ctx.fill(body);
    ctx.save();
    ctx.clip(body);
    // Broad slanted facets, like cut paper.
    ctx.fillStyle = paints.shade;
    for (let x = 90, n = 1; x < width; n++) {
      const breadth = 110 + 90 * Math.sin(n * 2.1);
      const lean = (top / 90) * 40 * Math.cos(n * 1.7);
      ctx.beginPath();
      ctx.moveTo(x, 10);
      ctx.lineTo(x + lean, -top);
      ctx.lineTo(x + breadth - lean, -top);
      ctx.lineTo(x + breadth, 10);
      ctx.fill();
      x += breadth + 260 + 120 * Math.sin(n * 3.3);
    }
    if (paints.grain) {
      ctx.fillStyle = paints.grain;
      ctx.fillRect(xAt(start), -top, xAt(end) - xAt(start), top + 10);
    }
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
) {
  const { x, y, r, rot, seed } = ball;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  // A slightly lumpy circle, different for every ball.
  const points = 10;
  const at = (i: number) => {
    const n = ((i % points) + points) % points;
    const lump = 1 + Math.sin(seed * 0.37 + n * 2.4) * 0.035;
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

  ctx.fillStyle = paints.snow;
  ctx.fill(shape);
  ctx.save();
  ctx.clip(shape);
  ctx.fillStyle = paints.shade;
  ctx.beginPath();
  ctx.moveTo(r * 0.2, -r * 1.2);
  ctx.lineTo(r * 1.2, -r * 1.2);
  ctx.lineTo(r * 1.2, r * 1.2);
  ctx.lineTo(r * 0.55, r * 1.2);
  ctx.fill();
  if (paints.grain) {
    ctx.fillStyle = paints.grain;
    ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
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

/** The scarf and carrot, left lying on the heap. */
export function drawFallenScarf(
  ctx: Ctx,
  scarf: Round & { tilt: number },
  alpha: number,
  paints: Paints,
) {
  const { x, y, r, tilt } = scarf;
  const thick = Math.max(3, r * 0.36);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(tilt * 0.5);
  ctx.lineCap = "round";
  ctx.lineWidth = thick;
  ctx.strokeStyle = paints.scarfShade;
  ctx.beginPath();
  ctx.moveTo(r * 0.2, 0);
  ctx.quadraticCurveTo(r * 0.6, r * 0.05, r * 0.85, r * 0.4);
  ctx.stroke();
  ctx.strokeStyle = paints.scarf;
  ctx.beginPath();
  ctx.moveTo(-r * 0.65, r * 0.2);
  ctx.quadraticCurveTo(-r * 0.1, -r * 0.3, r * 0.45, r * 0.08);
  ctx.stroke();
  ctx.fillStyle = paints.carrot;
  ctx.beginPath();
  ctx.moveTo(-r * 0.95, r * 0.1);
  ctx.lineTo(-r * 1.6, r * 0.42);
  ctx.lineTo(-r * 0.9, r * 0.4);
  ctx.closePath();
  ctx.fill();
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
    ctx.stroke(shape);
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
