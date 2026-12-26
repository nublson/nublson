import { PanSession, type PanInfo } from "motion";
import type { SnowBank } from "./bank";
import { STIRS_FROM, type Gust } from "./gust";
import type { Powder } from "./powder";
import type { Remain, Remains } from "./remains";
import {
  MIN_BALL,
  PACKING,
  PICK_UP,
  type Ball,
  type Snowballs,
} from "./snowballs";
import { heft, throwShare } from "./weight";
import { areaOf, clamp, isBuried, overLedge, type Wake, type World } from "./world";

/** A finger gets a 44px target on even the smallest ball. */
const TOUCH_RADIUS = 22;
/** How far a finger may stray from the ledge once it is rolling snow. */
const TOUCH_STRAY = 48;
/** A press this close to a ball was meant for it, not for the text behind. */
const NEAR_MISS = 22;
/** Beyond the hole that the pointer has just dug in the snow. */
const DUG = 40;

type PanHandlers = ConstructorParameters<typeof PanSession>[1];

/** The visitor's mouse or finger: rolls snow, and picks up and throws balls. */
export function createHand(
  world: World,
  snowballs: Snowballs,
  powder: Powder,
  remains: Remains,
  wake: Wake,
  wakeGround: () => void,
  /** Called when the visitor moves snow on the ledge. */
  onPlay: () => void,
) {
  const { ledge } = world;
  const root = document.documentElement;
  let pointer: { x: number; y: number; t: number } | null = null;
  let pointerVx = 0;
  let pointerVy = 0;
  let held: Ball | Remain | null = null;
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

  const distanceTo = (ball: Ball, x: number, y: number) => {
    const at = snowballs.onScreen(ball);
    return Math.hypot(at.x - x, at.y - y);
  };

  const ballAt = (x: number, y: number) =>
    snowballs.balls.findLast((ball) => distanceTo(ball, x, y) < ball.r + 2);

  const isControl = (target: EventTarget | null) =>
    target instanceof Element && target.closest("a, button, input, summary, [role=separator]") !== null;

  /** Pieces are small, so over a link they leave the pointer to the link. */
  const underMouse = (x: number, y: number, target: EventTarget | null) =>
    ballAt(x, y) ??
    (isControl(target) ? undefined : remains.pieceAt(x, y, false));

  /**
   * Fingers are blunt: a near miss still grabs the closest thing, except over
   * a link or below the ledge, where the tap was meant for the page. A ball on
   * the ground stands in front of the page, so it needs a better aim.
   */
  const nearTouch = (x: number, y: number, target: EventTarget | null) => {
    const exact = ballAt(x, y);
    if (exact) return exact;
    if (isControl(target)) return undefined;
    const piece = remains.pieceAt(x, y, true);
    const [ball] = snowballs.balls
      .filter((ball) => {
        const onLedge = ball.place === "ledge";
        if (onLedge && y > ledge.y + 4) return false;
        const reach = Math.max(onLedge ? TOUCH_RADIUS : 0, ball.r + 6);
        return distanceTo(ball, x, y) < reach;
      })
      .sort((a, b) => distanceTo(a, x, y) - distanceTo(b, x, y));
    if (!piece || !ball) return piece ?? ball;
    const at = remains.onScreen(piece);
    const toPiece = Math.hypot(at.x - x, at.y - y);
    return toPiece < distanceTo(ball, x, y) ? piece : ball;
  };

  const stopRolling = () => {
    touchRolling = false;
    delete root.dataset.snowRolling;
  };

  /** The snow is painted over the page, so a press on it lands on the text. */
  const isOnSnow = (x: number, y: number) => {
    // The pointer digs a hole on its way in, so the snow beside it counts too.
    const depthAround = (bank: SnowBank, at: number) =>
      Math.max(...[at - DUG, at, at + DUG].map((spot) => bank.heightAt(spot)));
    const groundTop = Math.max(12, depthAround(world.ground, x)) + 3;
    if (y >= world.height - groundTop) return true;
    const near = (ball: Ball) => distanceTo(ball, x, y) < ball.r + NEAR_MISS;
    if (snowballs.balls.some(near) || remains.pieceAt(x, y, true)) return true;
    if (!ledge.bank || !overLedge(world, x)) return false;
    const snowTop = Math.max(12, depthAround(ledge.bank, x - ledge.x) + 5);
    return y > ledge.y - snowTop && y < ledge.y + 9;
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
    const surface = world.height - world.ground.heightAt(x);
    if (y < surface - (touch ? 12 : 3)) return;
    wakeGround();
    const reach = 10;
    // Digs as deep as the pointer is, rather than clearing a whole dune.
    const area = world.ground.carve(
      Math.min(fromX, x) - reach,
      Math.max(fromX, x) + reach,
      Math.max(0, world.height - y - 6),
    );
    powder.puff(x, Math.min(y, world.height - 4), Math.min(12, area / 25), pointerVx);
  };

  const pushLedge = (
    fromX: number,
    x: number,
    y: number,
    touch: boolean,
  ) => {
    if (!ledge.bank || isBuried(world, x)) return;
    const from = fromX - ledge.x;
    const to = x - ledge.x;
    const depth = y - ledge.y;
    const snowTop = ledge.bank.heightAt(to) + 5;
    const reachUp = touchRolling ? TOUCH_STRAY : Math.max(touch ? 26 : 12, snowTop);
    const reachDown = touchRolling ? TOUCH_STRAY : touch ? 16 : 9;
    const dir = Math.sign(to - from);
    if (dir === 0 || depth < -reachUp || depth > reachDown) {
      packed = 0;
      return;
    }
    wake();
    onPlay();
    if (touch && !touchRolling) {
      touchRolling = true;
      // A slow roll must not turn into a text selection.
      root.dataset.snowRolling = "";
    }
    remains.nudge(from, to);
    if (dir !== packedDir) {
      packedDir = dir;
      packed = 0;
    }
    const swept = ledge.bank.sweep(
      Math.min(from, to) - 5,
      Math.max(from, to) + 5,
      0.96,
    );
    // What a ball can't pick up from a deep drift flies off as powder.
    const area = Math.min(swept, (Math.abs(to - from) + 5) * PICK_UP);
    if (swept > 12) {
      powder.puff(x, ledge.y - 4, Math.min(9, swept / 18), pointerVx, 0.7);
    }

    // The nearest free ball that is ahead of the pointer, or was passed over.
    const ball = snowballs.balls.find(
      (b) =>
        b.mode === "resting" &&
        b.place === "ledge" &&
        !b.below &&
        !snowballs.above(b) &&
        (b.x - from) * dir > -b.r * 0.5 &&
        (b.x - to) * dir < b.r + 4,
    );
    if (ball) {
      snowballs.grow(ball, area);
      const contact = to + dir * ball.r * 0.75;
      if ((contact - ball.x) * dir > 0) {
        ball.rot += (contact - ball.x) / ball.r;
        ball.x = contact;
      }
      ball.vx = clamp(pointerVx * (0.85 - 0.25 * heft(ball.r)), -700, 700);
      return;
    }
    packed += area * PACKING;
    if (packed > areaOf(MIN_BALL) && to > 0 && to < ledge.bank.width) {
      snowballs.add({
        x: to + dir * MIN_BALL,
        r: MIN_BALL,
        vx: clamp(pointerVx * 0.8, -700, 700),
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
      setCursor(underMouse(x, y, event.target) ? "grab" : null);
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
    const found = touch
      ? nearTouch(x, y, event.target)
      : underMouse(x, y, event.target);
    if (!found) {
      // Rolling snow with the button held must not select the page. A finger
      // only selects after a long press, so it waits until it is rolling.
      if (!touch && isOnSnow(x, y)) root.dataset.snowRolling = "";
      return;
    }
    wake();
    event.preventDefault();
    event.stopPropagation();
    onPlay();
    if ("part" in found) remains.pickUp(found);
    else snowballs.pickUp(found);
    held = found;
    grabX = found.x - x;
    grabY = found.y - y;
    lift = 0;
    liftTo = touch ? found.r + 24 : 0;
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
    const share = still ? 0 : "part" in held ? 1 : throwShare(held.r);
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
    if (held || nearTouch(touch.clientX, touch.clientY, event.target)) {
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

  /** In the hand a ball is the pointer: no easing, no lag. */
  const step = (dt: number) => {
    if (!held || !pointer) return;
    // Only the lift that brings it out from under a fingertip eases in.
    lift += (liftTo - lift) * (1 - Math.exp(-dt * 20));
    held.x = pointer.x + grabX;
    held.y = pointer.y + grabY - lift;
  };

  /** The wind of a pointer moving fast enough to stir the falling snow. */
  const gust = (now: number): Gust | null => {
    if (!pointer || now - pointer.t >= 60) return null;
    if (Math.hypot(pointerVx, pointerVy) <= STIRS_FROM) return null;
    return {
      x: pointer.x,
      y: pointer.y,
      vx: pointerVx,
      vy: pointerVy,
      reach: 120,
    };
  };

  /**
   * Only a listener that may block can stop a touch from scrolling, and it
   * makes the browser wait for us on every touch, so it's there only while
   * there is something in view to pick up.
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

  const stop = () => {
    abort.abort();
    holding?.end();
    listenForTouch(false);
    setCursor(null);
    stopRolling();
  };

  return { gust, listenForTouch, step, stop };
}
