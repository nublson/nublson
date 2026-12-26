import { animate, motionValue } from "motion";

/** Pulls the page back to an end, without a wobble. */
const SPRING = { type: "spring", stiffness: 200, damping: 28 } as const;
/** Coasts on at the speed it's let go with, then springs back at an end. */
const COAST = {
  type: "inertia",
  timeConstant: 325,
  power: 0.325,
  bounceStiffness: SPRING.stiffness,
  bounceDamping: SPRING.damping,
} as const;
/** A mouse wheel's notches are far apart, so they're smoothed. */
const NOTCH = 40;
/** Events this close together already move smoothly: it's a trackpad. */
const STREAM_MS = 20;
/** With no wheel event for this long, the next one starts a new scroll. */
const NEW_SCROLL_MS = 200;
/** How long a scroll can pull past an end before it springs back. */
const PULL_MS = 200;
/**
 * A scroll that reaches an end this fast, in px/s, is a flick: it bounces at its
 * own speed instead of pulling. Slower, the fingers may still be there.
 */
const FLICK = 500;
/** The fastest a flick bounces, about 40px past the end. */
const FASTEST = 1500;
/** A trackpad keeps sending events after the fingers lift. They're dropped. */
const MOMENTUM_MS = 700;
const KEYS: Record<string, number> = {
  ArrowUp: -NOTCH,
  ArrowDown: NOTCH,
  PageUp: -200,
  PageDown: 200,
};

/**
 * Scrolls a page the way Apple's devices do: past an end it gets harder to pull,
 * and springs back when let go. It's simulated, since not every browser bounces
 * and none lets a page choose to.
 *
 * `draw` gets how far down the page is, and how much of that is past an end.
 */
export function bouncyScroll(
  view: HTMLElement,
  page: HTMLElement,
  draw: (top: number, past: number) => void,
) {
  const top = motionValue(0);
  const end = () => Math.max(page.offsetHeight - view.clientHeight, 0);
  const inside = (y: number) => Math.min(Math.max(y, 0), end());

  // How far the page follows a pull past its end, and the pull behind that.
  const follow = (pull: number) => {
    const height = view.clientHeight || 1;
    return height * (1 - 1 / ((Math.abs(pull) * 0.55) / height + 1)) * Math.sign(pull);
  };
  const pullOf = (past: number) => {
    const height = view.clientHeight || 1;
    return ((height / (1 - Math.abs(past) / height) - height) / 0.55) * Math.sign(past);
  };

  const pullTo = (y: number, smooth = false) => {
    const to = inside(y) + follow(y - inside(y));
    if (smooth) animate(top, to, { type: "spring", visualDuration: 0.15, bounce: 0 });
    else {
      top.stop();
      top.set(to);
    }
  };
  /** Where the page would be if nothing held it back. */
  const at = () => inside(top.get()) + pullOf(top.get() - inside(top.get()));
  const letGo = (velocity = top.getVelocity()) => {
    const from = top.get();
    const to = inside(from);
    // A coast finds its own target, but Motion skips one that's told to stay.
    animate(top, to === from ? from + velocity : to, {
      ...COAST,
      velocity,
      min: 0,
      max: end(),
    });
  };

  const stopDrawing = top.on("change", (y) => draw(y, y - inside(y)));

  /** The end it last bounced at. Scrolling on from there scrolls the article. */
  let bouncedAt: number | null = null;
  let scroll = { inDemo: false, last: -Infinity, y: 0, past: 0, bounced: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;

  const bounce = (velocity = top.getVelocity()) => {
    clearTimeout(timer);
    if (!scroll.past || scroll.bounced) return;
    scroll.bounced = scroll.last;
    bouncedAt = inside(scroll.y);
    animate(top, bouncedAt, { ...SPRING, velocity });
  };

  /** Scrolls by `delta`. Returns whether the demo took it. */
  const scrollBy = (delta: number, now: number) => {
    const passed = now - scroll.last;
    const isNew = passed > NEW_SCROLL_MS;
    const isStream = passed <= STREAM_MS;
    if (isNew) {
      bounce();
      const y = inside(at());
      const leaves = inside(y + delta) === y && bouncedAt === y;
      scroll = { inDemo: !leaves, last: now, y, past: 0, bounced: 0 };
    }
    scroll.last = now;
    if (!scroll.inDemo) return false;

    if (scroll.bounced) {
      // Turning back is a scroll of its own.
      if (inside(scroll.y + delta) === inside(scroll.y)) {
        scroll.inDemo = now - scroll.bounced < MOMENTUM_MS;
        return scroll.inDemo;
      }
      scroll.y = inside(scroll.y);
      scroll.past = scroll.bounced = 0;
    }
    scroll.y += delta;
    clearTimeout(timer);
    if (scroll.y === inside(scroll.y)) {
      scroll.past = 0;
      bouncedAt = null;
    } else {
      const speed = (Math.abs(delta) / Math.max(passed, 1)) * 1000;
      const isFlick = !isNew && !scroll.past && speed > FLICK;
      scroll.past ||= now;
      // It has reached the end by now, so it sets off from there.
      if (isFlick && isStream) pullTo(inside(scroll.y));
      if (isFlick) bounce(Math.min(speed, FASTEST) * Math.sign(delta));
      else if (now - scroll.past >= PULL_MS) bounce();
      else timer = setTimeout(bounce, PULL_MS / 2);
      if (scroll.bounced) return true;
    }
    pullTo(scroll.y, Math.abs(delta) >= NOTCH && !isStream);
    return true;
  };

  const onWheel = (event: WheelEvent) => {
    const { deltaX, deltaY, deltaMode } = event;
    if (event.ctrlKey || !deltaY || Math.abs(deltaX) > Math.abs(deltaY)) return;
    const unit = [1, 16, view.clientHeight][deltaMode];
    // What the browser won't let go of is already scrolling the article.
    if (!event.cancelable) scroll = { ...scroll, inDemo: false, last: event.timeStamp };
    else if (scrollBy(deltaY * unit, event.timeStamp)) event.preventDefault();
  };
  /** A scroll that began on the article keeps going when the demo comes by. */
  const onArticleWheel = (event: WheelEvent) => {
    if (view.contains(event.target as Node)) return;
    bounce();
    scroll = { ...scroll, inDemo: false, last: event.timeStamp };
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const delta = KEYS[event.key];
    if (delta && scrollBy(delta, event.timeStamp)) event.preventDefault();
  };
  const onLeave = () => {
    bouncedAt = null;
  };

  view.addEventListener("wheel", onWheel, { passive: false });
  view.addEventListener("keydown", onKeyDown);
  view.addEventListener("pointerleave", onLeave);
  window.addEventListener("wheel", onArticleWheel, { passive: true });

  return {
    at,
    end,
    pullTo,
    letGo,
    stop: () => {
      clearTimeout(timer);
      stopDrawing();
      top.stop();
      view.removeEventListener("wheel", onWheel);
      view.removeEventListener("keydown", onKeyDown);
      view.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("wheel", onArticleWheel);
    },
  };
}
