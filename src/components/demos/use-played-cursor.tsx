"use client";

import { cn } from "@/lib/utils";
import { MousePointer2, type LucideIcon } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import {
  useDemoVersion,
  useShowNextVersion,
  type DemoVersion,
} from "./demo-stage";

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Boxes of the elements in a `data-slot`, relative to the demo's root. */
export const boxesIn = (root: HTMLElement, slot: string): Box[] => {
  const origin = root.getBoundingClientRect();
  return [...root.querySelectorAll(`[data-slot=${slot}]`)].map((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return {
      left: left - origin.left,
      right: right - origin.left,
      top: top - origin.top,
      bottom: bottom - origin.top,
    };
  });
};

/** The point `across` a box (0 to 1), halfway down it. */
export const pointIn = (
  { left, right, top, bottom }: Box,
  across: number,
): Point => ({
  x: left + (right - left) * across,
  y: (top + bottom) / 2,
});

/** What a script moves the played cursor with. */
export interface Hand {
  wait: (ms: number) => Promise<void>;
  /**
   * Moves the cursor, easing in and out. In a straight line, or swinging up or
   * down first, so it comes in level with what it's heading for.
   */
  glide: (to: Point, ms: number, swing?: boolean) => Promise<void>;
  /** Says whether the cursor is over what it drags, which changes its icon. */
  hover: (over: boolean) => void;
  press: (down: boolean) => void;
}

/** Whether the screen matches, for a demo that plays by itself there. */
const playsWhere = (hover: "none" | "hover") => {
  const media = `(hover: ${hover}) and (prefers-reduced-motion: no-preference)`;
  return {
    subscribe: (onChange: () => void) => {
      const query = window.matchMedia?.(media);
      query?.addEventListener("change", onChange);
      return () => query?.removeEventListener("change", onChange);
    },
    matches: () => window.matchMedia?.(media).matches ?? false,
  };
};
const PLAYS_ON = { touch: playsWhere("none"), mouse: playsWhere("hover") };

/**
 * Plays a demo's script over and over on the screens that can't show the real
 * thing: touch ones, unless `playsOn` says otherwise. It has a cursor of its own
 * and flips the frame's Before/After switch after each run. It plays only while it
 * can be seen. Render `cursor` last in the root, and call `togglePause` when the
 * root is clicked: `cursor` holds a button that pauses from the keyboard that way.
 */
export function usePlayedCursor(
  rootRef: RefObject<HTMLElement | null>,
  {
    script,
    onMove,
    hoverIcon: HoverIcon,
    fingertip = false,
    playsOn = "touch",
  }: {
    script: (hand: Hand) => Promise<void>;
    onMove: (p: Point) => void;
    /** What the cursor turns into over its target, centered on its point. */
    hoverIcon?: LucideIcon;
    /** Plays a finger instead of a mouse, faint while it isn't touching. */
    fingertip?: boolean;
    playsOn?: keyof typeof PLAYS_ON;
  },
) {
  const version = useDemoVersion();
  const showNextVersion = useShowNextVersion();
  const auto = useSyncExternalStore(
    PLAYS_ON[playsOn].subscribe,
    PLAYS_ON[playsOn].matches,
    () => false,
  );
  const [pausedIn, setPausedIn] = useState<DemoVersion | null>(null);
  // Picking the other version plays it.
  if (pausedIn && pausedIn !== version) setPausedIn(null);
  const [inView, setInView] = useState(false);

  /** The cursor moves without React, so the demo isn't redrawn. */
  const cursorRef = useRef<HTMLSpanElement>(null);
  const cursorAt = useRef<Point | null>(null);
  const [cursorShown, setCursorShown] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [pressed, setPressed] = useState(false);
  /** What's playing now, called on each frame with the ms since the last. */
  const step = useRef<((passed: number) => void) | null>(null);

  /**
   * Calls `onFrame` with how far through `ms` it is, 0 to 1. Everything played
   * goes through here, so when the clock stops it all waits, mid-move.
   */
  const frames = (ms: number, onFrame?: (progress: number) => void) =>
    new Promise<void>((resolve) => {
      let elapsed = 0;
      step.current = (passed) => {
        elapsed += passed;
        const progress = Math.min(elapsed / ms, 1);
        onFrame?.(progress);
        if (progress < 1) return;
        step.current = null;
        resolve();
      };
    });

  const placeCursor = (p: Point) => {
    cursorAt.current = p;
    cursorRef.current!.style.transform = `translate(${p.x}px, ${p.y}px)`;
  };

  const hand: Hand = {
    wait: (ms) => frames(ms),
    glide: (to, ms, swing = false) => {
      const from = cursorAt.current!;
      return frames(ms, (t) => {
        const eased = t * t * (3 - 2 * t);
        const across = swing ? eased ** 2 : eased;
        const down = swing ? 1 - (1 - eased) ** 2 : eased;
        const p = {
          x: from.x + (to.x - from.x) * across,
          y: from.y + (to.y - from.y) * down,
        };
        placeCursor(p);
        onMove(p);
      });
    },
    hover: setHovering,
    press: setPressed,
  };

  const play = async () => {
    const { width, height } = rootRef.current!.getBoundingClientRect();
    placeCursor(cursorAt.current ?? { x: width * 0.7, y: height * 0.6 });
    setCursorShown(true);
    while (true) {
      setHovering(false);
      setPressed(false);
      await script(hand);
      showNextVersion();
    }
  };

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        // Nothing shows that it's paused, so it plays when it's back.
        if (!entry.isIntersecting) setPausedIn(null);
      },
      { threshold: 0.5 },
    );
    observer.observe(rootRef.current!);
    return () => observer.disconnect();
  }, [rootRef]);

  // A new version drops what was playing, so the clock starts it from the top.
  useEffect(
    () => () => {
      step.current = null;
    },
    [version],
  );

  // The clock runs only while the demo can be seen.
  const startPlaying = useEffectEvent(play);
  const running = auto && inView && !pausedIn;
  useEffect(() => {
    if (!running) return;
    let last: number | undefined;
    const tick = (now: number) => {
      if (!step.current) startPlaying();
      step.current?.(now - (last ?? now));
      last = now;
      frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);

  return {
    /** Whether the demo plays itself, so it shouldn't answer to the reader. */
    auto,
    /** Whether the played cursor is over what it drags. */
    hovering,
    /** Whether the played cursor is holding its button down. */
    pressed,
    togglePause: () => setPausedIn(pausedIn ? null : version),
    cursor: auto && (
      <>
        {/* A tap's counterpart for the keyboard: its click reaches the root's. */}
        <button
          type="button"
          aria-label={pausedIn ? "Play demo" : "Pause demo"}
          className="pointer-events-none absolute inset-0 rounded-lg outline-ring focus-visible:outline-2"
        />
        <span
          ref={cursorRef}
          data-slot="cursor"
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-0 left-0 transition-opacity duration-200 ease-(--ease-out)",
            !cursorShown && "opacity-0",
          )}
        >
          {fingertip ? (
            <span
              className={cn(
                "absolute size-8 -translate-1/2 rounded-full border border-foreground/30 bg-foreground/20 transition-[scale,opacity] duration-150 ease-(--ease-out)",
                !pressed && "scale-125 opacity-40",
              )}
            />
          ) : hovering && HoverIcon ? (
            <HoverIcon
              className={cn(
                "absolute size-5 max-w-none -translate-1/2 stroke-foreground drop-shadow-[0_0_1px_var(--background)] transition-[scale] duration-100 ease-(--ease-out)",
                pressed && "scale-90",
              )}
            />
          ) : (
            <MousePointer2
              className={cn(
                "absolute -top-0.5 -left-0.5 size-4 max-w-none origin-top-left fill-foreground stroke-background transition-[scale] duration-100 ease-(--ease-out)",
                pressed && "scale-90",
              )}
            />
          )}
        </span>
      </>
    ),
  };
}
