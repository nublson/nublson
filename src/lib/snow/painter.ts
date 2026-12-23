import {
  drawArms,
  drawBall,
  drawBank,
  drawCap,
  drawFace,
  drawFallenScarf,
  drawPiece,
  drawScarf,
  makePaints,
} from "./draw";
import type { createFlakes } from "./flakes";
import type { createImpact } from "./impact";
import type { Powder } from "./powder";
import { SCARF_SECONDS, type Snowballs } from "./snowballs";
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
  impact: ReturnType<typeof createImpact>;
}

/** Paints the scene, a layer at a time; null where canvas isn't supported. */
export function createPainter(canvases: SnowCanvases, scene: Scene) {
  const backCtx = canvases.back.getContext("2d");
  const ledgeCtx = canvases.ledge.getContext("2d");
  const frontCtx = canvases.front.getContext("2d");
  if (!backCtx || !ledgeCtx || !frontCtx) return null;
  const { world, flakes, spills, snowballs, powder, impact } = scene;
  const { ledge } = world;
  let paints = makePaints(false);

  const drawLedge = () => {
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
    drawBank(ledgeCtx, ledge.bank, paints, 2, impact.ledge.offsets);
    drawLostScarf(ledgeCtx, "ledge");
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

  const drawLostScarf = (ctx: CanvasRenderingContext2D, place: Place) => {
    const { scarf } = snowballs;
    if (scarf?.place !== place) return;
    const fade = clamp(SCARF_SECONDS - scarf.age, 0, 1);
    drawFallenScarf(ctx, scarf, fade, paints);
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
    drawBalls(frontCtx, "ground");
    drawBank(frontCtx, world.ground, paints, 0, impact.ground.offsets);
    drawLostScarf(frontCtx, "ground");
    frontCtx.restore();
    for (const ball of snowballs.balls) {
      if (ball.mode !== "resting") drawBall(frontCtx, ball, paints);
    }
    frontCtx.fillStyle = paints.powder;
    for (const grain of powder.grains) {
      frontCtx.globalAlpha = clamp(grain.life * 3, 0, 1);
      frontCtx.beginPath();
      frontCtx.arc(grain.x, grain.y, grain.r, 0, Math.PI * 2);
      frontCtx.fill();
    }
    frontCtx.globalAlpha = 1;
  };

  return {
    drawFlakes,
    drawFront,
    drawLedge,
    setDark: (dark: boolean) => {
      paints = makePaints(dark);
    },
  };
}
