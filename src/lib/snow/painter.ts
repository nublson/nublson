import {
  drawArms,
  drawBall,
  drawBank,
  drawCap,
  drawFace,
  drawPiece,
  drawRemain,
  drawScarf,
  makePaints,
} from "./draw";
import type { createFlakes } from "./flakes";
import type { createImpact } from "./impact";
import type { Powder } from "./powder";
import type { Remain, Remains } from "./remains";
import type { Snowballs } from "./snowballs";
import type { createSpills } from "./spills";
import { clamp, LEDGE_ROOM, type Place, type World } from "./world";

/** Room either side of the ledge, for a ball at the edge, and below it. */
const LEDGE_SIDE = 40;
const LEDGE_DROP = 8;

export interface SnowCanvases {
  /** Fixed, behind the page: falling flakes. */
  back: HTMLCanvasElement;
  /** Absolute, moves with the page: snow and balls on the ledge. */
  ledge: HTMLCanvasElement;
  /** Fixed, above the page: the ground, balls in flight and powder. */
  front: HTMLCanvasElement;
}

/** A chunk of a broken ball is a good deal rougher than a rolled one. */
const CHUNK_LUMPS = 0.09;

/** Canvas pixels per CSS pixel: as sharp as the screen, up to a phone's 3. */
const screenDensity = () => Math.min(window.devicePixelRatio || 1, 3);

function resizeCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): number {
  const dpr = screenDensity();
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

/** 0 to 1 with a small overshoot, starting a quarter second after stacking. */
const pop = (seconds: number) => {
  const t = clamp((seconds - 0.25) / 0.35, 0, 1) - 1;
  return 1 + 2.7 * t ** 3 + 1.7 * t ** 2;
};

interface Scene {
  world: World;
  flakes: ReturnType<typeof createFlakes>;
  spills: ReturnType<typeof createSpills>;
  snowballs: Snowballs;
  powder: Powder;
  remains: Remains;
  impact: ReturnType<typeof createImpact>;
}

/** Paints the scene, a layer at a time; null where canvas isn't supported. */
export function createPainter(canvases: SnowCanvases, scene: Scene) {
  const backCtx = canvases.back.getContext("2d");
  const ledgeCtx = canvases.ledge.getContext("2d");
  const frontCtx = canvases.front.getContext("2d");
  if (!backCtx || !ledgeCtx || !frontCtx) return null;
  const { world, flakes, spills, snowballs, powder, remains, impact } = scene;
  const { ledge } = world;
  let isDark = false;
  let density = screenDensity();
  let paints = makePaints(isDark, density);

  /** The grain is made for one density, which changes with zoom and screen. */
  const matchDensity = () => {
    if (screenDensity() === density) return;
    density = screenDensity();
    paints = makePaints(isDark, density);
  };

  const drawLedge = () => {
    matchDensity();
    const canvas = canvases.ledge;
    if (!ledge.bank) {
      canvas.classList.add("hidden");
      return;
    }
    // Clamped to the page so a ball at the edge never adds a scrollbar.
    const left = Math.max(0, ledge.x - LEDGE_SIDE);
    const right = Math.min(world.width, ledge.x + ledge.bank.width + LEDGE_SIDE);
    const top = ledge.y + window.scrollY - LEDGE_ROOM;
    // A class, as an inline style would override `print:hidden`.
    canvas.classList.remove("hidden");
    canvas.style.transform = `translate(${left}px, ${top}px)`;
    const h = LEDGE_ROOM + LEDGE_DROP;
    const dpr = resizeCanvas(canvas, right - left, h);
    ledgeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ledgeCtx.clearRect(0, 0, right - left, h);
    // Well off screen: nothing to paint.
    if (ledge.y < -220 || ledge.y - LEDGE_ROOM > world.height + 200) return;
    ledgeCtx.save();
    // Never below the ground: a phone shows the page behind its toolbar too.
    ledgeCtx.beginPath();
    ledgeCtx.rect(0, 0, right - left, world.height - ledge.y + LEDGE_ROOM);
    ledgeCtx.clip();
    ledgeCtx.translate(ledge.x - left, LEDGE_ROOM);
    // Behind the bank, so the growing heap swallows the pieces.
    drawHeaps(ledgeCtx, "ledge");
    // Behind it too, so rising snow covers them from below.
    ledgeCtx.save();
    ledgeCtx.beginPath();
    ledgeCtx.rect(-LEDGE_SIDE, -LEDGE_ROOM, right - left + LEDGE_SIDE, LEDGE_ROOM);
    ledgeCtx.clip();
    drawBroken(ledgeCtx, "ledge");
    drawRemains(ledgeCtx, ({ place }) => place === "ledge");
    ledgeCtx.restore();
    drawBank(ledgeCtx, ledge.bank, paints, 2, impact.ledge.offsets);
    drawBalls(ledgeCtx, "ledge");
    ledgeCtx.restore();
  };

  const drawHeaps = (ctx: CanvasRenderingContext2D, place: Place) => {
    for (const heap of snowballs.heaps) {
      if (heap.place !== place) continue;
      ctx.save();
      ctx.translate(0, -heap.base);
      heap.slump.pieces.forEach((piece, i) =>
        drawPiece(ctx, piece, heap.slump.shapeOf(i), paints),
      );
      ctx.restore();
    }
  };

  /** What a burst ball leaves in the snow, which closes over it. */
  const drawBroken = (ctx: CanvasRenderingContext2D, place: Place) => {
    const { cores, chunks } = snowballs.bursts;
    for (const core of cores) {
      if (core.place === place) drawBall(ctx, core, paints);
    }
    for (const chunk of chunks) {
      if (chunk.mode === "lying" && chunk.place === place) {
        drawBall(ctx, chunk, paints, CHUNK_LUMPS);
      }
    }
  };

  const drawRemains = (
    ctx: CanvasRenderingContext2D,
    isWanted: (piece: Remain) => boolean,
  ) => {
    for (const piece of remains.all) {
      if (piece.mode !== "resting" || !isWanted(piece)) continue;
      drawRemain(ctx, piece, piece.x, piece.y, paints);
    }
  };

  const drawBalls = (ctx: CanvasRenderingContext2D, place: Place) => {
    const balls = snowballs.balls.filter(
      (ball) => ball.mode === "resting" && ball.place === place,
    );
    // From the ground up, so a ball hides the snow it rests on.
    balls.sort((a, b) => b.y - a.y);
    const heads = balls.filter((ball) => ball.headFor > 0.25);
    for (const head of heads) {
      const body = head.below;
      if (!body) continue;
      const { alarm, flail } = head;
      drawArms(ctx, body, pop(head.headFor), alarm, flail, paints);
    }
    for (const ball of balls) {
      drawBall(ctx, ball, paints);
      drawCap(ctx, ball, ball.cap, paints);
    }
    for (const head of heads) {
      const body = head.below;
      if (!body) continue;
      const tilt = head.lean.angle * 1.4;
      drawScarf(ctx, head, body, tilt, pop(head.headFor), paints);
      drawFace(ctx, head, tilt, pop(head.headFor), head.alarm, paints);
    }
  };

  const drawFlakes = () => {
    const dpr = resizeCanvas(canvases.back, world.width, world.height);
    backCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    backCtx.clearRect(0, 0, world.width, world.height);
    backCtx.fillStyle = paints.flake;
    for (const flake of flakes.all) {
      const { x } = flake;
      // Thinner behind the text column, so reading stays easy.
      const inColumn = Math.abs(x - world.width / 2) < 336 ? 0.55 : 1;
      const fadeIn = clamp(flake.y / 120, 0, 1);
      backCtx.globalAlpha = flake.alpha * fadeIn * inColumn;
      backCtx.beginPath();
      backCtx.arc(x, flake.y, flake.r, 0, Math.PI * 2);
      backCtx.fill();
    }
    backCtx.globalAlpha = 1;
    backCtx.fillStyle = paints.powder;
    for (const { x, y, r } of spills.all) {
      backCtx.beginPath();
      backCtx.arc(x, y, r, 0, Math.PI * 2);
      backCtx.fill();
    }
  };

  const drawFront = () => {
    matchDensity();
    const dpr = resizeCanvas(canvases.front, world.width, world.height);
    frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    frontCtx.clearRect(0, 0, world.width, world.height);
    // Behind the ground, so it rises out of the snow.
    for (const { x, y, r, life } of powder.mist) {
      frontCtx.globalAlpha = life * 0.32;
      // Low and wide: a haze along the ground rather than round clouds.
      frontCtx.drawImage(paints.mist, x - r * 2.4, y - r, r * 4.8, r * 2);
    }
    frontCtx.globalAlpha = 1;
    frontCtx.save();
    frontCtx.translate(0, world.height);
    // In front of what stands on it, which is a little sunk in.
    drawHeaps(frontCtx, "ground");
    drawBroken(frontCtx, "ground");
    drawBalls(frontCtx, "ground");
    drawRemains(frontCtx, (p) => p.place === "ground" && p.sunk > 0);
    drawBank(frontCtx, world.ground, paints, 0, impact.ground.offsets);
    drawRemains(frontCtx, (p) => p.place === "ground" && p.sunk === 0);
    frontCtx.restore();
    for (const ball of snowballs.balls) {
      if (ball.mode !== "resting") drawBall(frontCtx, ball, paints);
    }
    for (const piece of remains.all) {
      if (piece.mode === "resting") continue;
      drawRemain(frontCtx, piece, piece.x, piece.y, paints);
    }
    frontCtx.fillStyle = paints.powder;
    for (const grain of powder.grains) {
      frontCtx.globalAlpha = clamp(grain.life * 3, 0, 1);
      frontCtx.beginPath();
      frontCtx.arc(grain.x, grain.y, grain.r, 0, Math.PI * 2);
      frontCtx.fill();
    }
    frontCtx.globalAlpha = 1;
    // Over the powder, which looks like dirt on white snow.
    for (const chunk of snowballs.bursts.chunks) {
      if (chunk.mode === "air") drawBall(frontCtx, chunk, paints, CHUNK_LUMPS);
    }
  };

  return {
    drawFlakes,
    drawFront,
    drawLedge,
    setDark: (dark: boolean) => {
      isDark = dark;
      paints = makePaints(isDark, density);
    },
  };
}
