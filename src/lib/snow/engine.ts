import { SnowBank } from "./bank";
import { createFlakes } from "./flakes";
import { STIRS_FROM, type Gust } from "./gust";
import { createHand } from "./hand";
import { createImpact } from "./impact";
import { createPainter, type SnowCanvases } from "./painter";
import { createPowder } from "./powder";
import {
  drift,
  dunes,
  groundProfile,
  ledgeProfile,
  textsAbove,
} from "./profiles";
import { createRemains } from "./remains";
import { keepScene, keptScene, starters } from "./scene";
import { CAP_SECONDS, createSnowballs } from "./snowballs";
import { createSpills } from "./spills";
import { clamp, LEDGE_ROOM, random, type World } from "./world";

export type { SnowCanvases };

/** Marks the element whose top edge collects snow; the first on a page wins. */
const LEDGE_SELECTOR = "[data-snow-ledge]";

const REGROW_SECONDS = 45;
/** How long it has to snow for the ledge, and the ground, to fill up. */
const LEDGE_FULL_SECONDS = 180;
const GROUND_FULL_SECONDS = 600;

/** With nothing moving but flakes, about 30 frames a second is plenty. */
const IDLE_DELAY_MS = 26;
/** Flakes drift about a pixel in this time; repainting sooner shows nothing. */
const FLAKE_REPAINT_MS = 24;
/** How often resting snow is repainted, to show it slowly growing back. */
const IDLE_REPAINT_MS = 250;

/**
 * Runs the snow: keeps track of the page, steps every part of the scene and
 * repaints what changed. Returns a function that stops it.
 */
export function startSnow(canvases: SnowCanvases): () => void {
  const root = document.documentElement;
  const world: World = {
    width: 0,
    height: 0,
    ground: new SnowBank(1, () => 0),
    ledge: { x: 0, y: 0, bottom: 0, width: 0, bank: null },
  };
  const { ledge } = world;
  /** Seconds it has been snowing; it doesn't count while the tab is hidden. */
  let snowedFor = 0;

  let ledgeEl: Element | null = null;
  let ledgePageY = 0;
  let nextLedgeLookup = 0;
  /** The page the ledge is on: by the time it's gone, the address is new. */
  let ledgePage = "";
  /** The visitor has moved some snow here, so it's worth keeping. */
  let played = false;

  /** Resting snow needs a repaint. */
  let dirty = true;
  let lastRepaint = 0;
  let lastFlakes = 0;
  let awakeUntil = 0;
  /** Snow on the ground is still moving until then. */
  let groundUntil = 0;
  let frontWasBusy = false;
  let wasLively = false;
  let idleTimer = 0;
  let dark = root.classList.contains("dark");
  let frame = 0;
  let last = performance.now();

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

  const powder = createPowder(world);
  const flakes = createFlakes(world);
  const spills = createSpills(world, wake);
  const remains = createRemains(world, wakeGround);
  const snowballs = createSnowballs(world, powder, remains, wake, wakeGround);
  const impact = createImpact(world, snowballs, powder, remains, wakeGround);
  const painter = createPainter(canvases, {
    world,
    flakes,
    spills,
    snowballs,
    powder,
    remains,
    impact,
  });
  if (!painter) return () => {};
  painter.setDark(dark);
  const hand = createHand(world, snowballs, powder, remains, wake, wakeGround, () => {
    played = true;
  });

  const layout = () => {
    const nextWidth = root.clientWidth;
    const nextHeight = window.innerHeight;
    if (nextWidth === world.width && nextHeight === world.height) return;
    const widthChanged = nextWidth !== world.width;
    world.width = nextWidth;
    world.height = nextHeight;
    dirty = true;
    // Mobile browsers change the height as their toolbar hides: keep the snow.
    if (!widthChanged) return;
    world.ground = new SnowBank(
      world.width,
      groundProfile(world.width),
      1,
      dunes(world.width, world.height, random(0, 6)),
      Math.min(1, snowedFor / GROUND_FULL_SECONDS),
    );
    impact.resetGround();
    spills.clear();
    flakes.reset();
  };

  const findLedge = (now: number) => {
    if (!ledgeEl?.isConnected) {
      if (ledgeEl) {
        keep();
        ledgeEl = null;
        ledge.bank = null;
        snowballs.clear();
        remains.clear();
        dirty = true;
      }
      if (now < nextLedgeLookup) return;
      nextLedgeLookup = now + 400;
      ledgeEl = document.querySelector(LEDGE_SELECTOR);
      if (!ledgeEl) return;
      ledgePage = window.location.pathname;
      ledge.width = 0;
      played = false;
    }
    const rect = ledgeEl.getBoundingClientRect();
    const pageY = rect.top + window.scrollY;
    if (Math.abs(pageY - ledgePageY) > 0.1 || rect.left !== ledge.x) {
      ledgePageY = pageY;
      dirty = true;
    }
    ledge.x = rect.left;
    ledge.y = rect.top;
    ledge.bottom = rect.bottom;
    if (rect.width < 1) {
      ledge.bank = null;
    } else if (!ledge.bank || Math.abs(ledge.bank.width - rect.width) > 1) {
      const texts = textsAbove(ledgeEl);
      const resting = ledge.width > 0 ? snowballs.resting() : null;
      ledge.bank = new SnowBank(
        rect.width,
        ledgeProfile(rect.width),
        0.6,
        drift(rect.width, texts, random(0, 6)),
        Math.min(1, snowedFor / LEDGE_FULL_SECONDS),
      );
      impact.resetLedge();
      const lying = remains.kept();
      snowballs.clear();
      remains.clear();
      dirty = true;
      ledge.width = rect.width;
      if (resting) {
        snowballs.setOut(resting);
        remains.setOut(lying);
        return;
      }
      const kept = keptScene(ledgePage);
      // It has been snowing on them in the meantime.
      remains.setOut(kept?.remains ?? []);
      if (kept?.balls.length) {
        snowballs.setOut(kept.balls, kept.secondsAway / CAP_SECONDS);
      }
      else snowballs.setOut(starters(rect.width, texts));
    }
  };

  const keep = () => {
    // A snowman can also break by scrolling alone, and that is worth keeping.
    if (!played && remains.all.length === 0) return;
    if (ledge.width === 0) return;
    keepScene(ledgePage, snowballs.resting(), remains.kept());
  };

  /** What is moving fast enough to stir the falling snow. */
  const findGusts = (now: number): Gust[] => {
    const gusts: Gust[] = [];
    const fromHand = hand.gust(now);
    if (fromHand) gusts.push(fromHand);
    for (const { mode, x, y, vx, vy, r } of snowballs.balls) {
      if (mode !== "air" || Math.hypot(vx, vy) <= STIRS_FROM) continue;
      gusts.push({ x, y, vx, vy, reach: r + 60 });
    }
    return gusts;
  };

  const isLively = (now: number) =>
    now < awakeUntil ||
    powder.active ||
    impact.ground.active ||
    impact.ledge.active ||
    snowballs.moving ||
    remains.moving;

  const update = (elapsed: number, now: number) => {
    // Flakes drift on through a slow frame; the physics takes small steps.
    const dt = Math.min(elapsed, 1 / 30);
    layout();
    findLedge(now);
    snowedFor += elapsed;
    world.ground.step(elapsed, REGROW_SECONDS, GROUND_FULL_SECONDS);
    ledge.bank?.step(elapsed, REGROW_SECONDS, LEDGE_FULL_SECONDS);
    spills.step(elapsed);
    impact.step(elapsed, dt);
    flakes.step(now / 1000, findGusts(now), snowballs.balls, elapsed);
    hand.step(dt);
    snowballs.step(dt, elapsed);
    remains.step(dt, elapsed);
    const inView = ledge.y > -LEDGE_ROOM && ledge.y < world.height + LEDGE_ROOM;
    hand.listenForTouch(
      remains.flying ||
        remains.onGround ||
        snowballs.balls.some(
        ({ mode, place }) => inView || mode !== "resting" || place === "ground",
      ),
    );
    powder.step(dt);
  };

  const tick = (now: number) => {
    const elapsed = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    const isDark = root.classList.contains("dark");
    if (isDark !== dark) {
      dark = isDark;
      painter.setDark(dark);
      dirty = true;
    }
    update(elapsed, now);
    // Two of the layers cover the whole screen, so each is repainted only when
    // it has something new to show.
    if (dirty || flakes.gusting || now - lastFlakes > FLAKE_REPAINT_MS) {
      painter.drawFlakes();
      lastFlakes = now;
    }
    const lively = isLively(now);
    const frontBusy =
      now < groundUntil ||
      impact.ground.active ||
      powder.active ||
      remains.flying ||
      snowballs.bursts.active ||
      (lively && (snowballs.onGround || remains.onGround)) ||
      snowballs.balls.some((ball) => ball.mode !== "resting");
    const rested = dirty || now - lastRepaint > IDLE_REPAINT_MS;
    if (rested) lastRepaint = now;
    if (lively || rested) painter.drawLedge();
    // Once more after it calms down, so nothing is left behind on it.
    if (frontBusy || frontWasBusy || rested) painter.drawFront();
    frontWasBusy = frontBusy;
    dirty = wasLively && !lively;
    wasLively = lively;
    if (lively || flakes.gusting) {
      frame = requestAnimationFrame(tick);
    } else {
      idleTimer = window.setTimeout(() => {
        idleTimer = 0;
        frame = requestAnimationFrame(tick);
      }, IDLE_DELAY_MS);
    }
  };

  const abort = new AbortController();
  const { signal } = abort;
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
    hand.stop();
    delete root.dataset.snowing;
  };
}
