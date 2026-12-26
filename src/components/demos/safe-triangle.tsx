"use client";

import { cn } from "@/lib/utils";
import {
  Calendar,
  ChevronRight,
  File,
  Folder,
  Inbox,
  MousePointer2,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useDemoVersion, useShowNextVersion, type DemoVersion } from "./demo-stage";

interface Item {
  label: string;
  icon: LucideIcon;
  submenu?: string[];
}

const ITEMS: Item[] = [
  { label: "Inbox", icon: Inbox },
  {
    label: "Projects",
    icon: Folder,
    submenu: ["Website", "Mobile app", "Brand", "Research", "Archive"],
  },
  { label: "Calendar", icon: Calendar },
  { label: "Files", icon: File },
  { label: "Team", icon: Users, submenu: ["Design", "Engineering", "Support"] },
  { label: "Settings", icon: Settings },
];

/** The item the self-playing cursor opens, and what it's after in there. */
const PLAYED = { item: 1, subitem: 2 };

/** Touch has no hover to try, so there the demo plays by itself. */
const PLAYS_ITSELF =
  "(hover: none) and (prefers-reduced-motion: no-preference)";

const subscribePlaysItself = (onChange: () => void) => {
  const query = window.matchMedia?.(PLAYS_ITSELF);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
};
const playsItself = () => window.matchMedia?.(PLAYS_ITSELF).matches ?? false;

/**
 * How far behind the pointer the checked triangle starts, so a shaky hand stays
 * in. The drawn one starts at the pointer.
 */
const SLACK = 8;
/** A pointer resting on another item this long meant that item, in ms. */
const REST = 300;

interface Point {
  x: number;
  y: number;
}

type Triangle = [Point, Point, Point];

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The point `across` a box (0 to 1), halfway down it. */
const pointIn = ({ left, right, top, bottom }: Box, across: number): Point => ({
  x: left + (right - left) * across,
  y: (top + bottom) / 2,
});

/** Whether `p` is inside the triangle: on the same side of all three edges. */
export function inTriangle(p: Point, [a, b, c]: Triangle) {
  const side = (from: Point, to: Point) =>
    (to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x);
  const sides = [side(a, b), side(b, c), side(c, a)];
  return sides.every((s) => s >= 0) || sides.every((s) => s <= 0);
}

const toPoints = (points: Point[]) =>
  points.map(({ x, y }) => `${x},${y}`).join(" ");

const ROW =
  "flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] leading-5 text-muted-foreground";
const ROW_ACTIVE = "bg-foreground/6 text-foreground";
const MENU =
  "rounded-[10px] border border-border bg-popover p-1 shadow-xs select-none";

/**
 * A sidebar whose submenus open on hover. Before, the item under the pointer
 * always wins, so cutting the corner to a submenu closes it. After, a triangle
 * runs from the pointer to the submenu's near corners. It stays where the
 * pointer left the item, and while the pointer is inside it, the submenu stays
 * open. It's drawn like a note on top of the menu, not a part of it.
 *
 * Built by hand because Radix's and Base UI's menus have the triangle built in,
 * with no way to turn it off or draw it.
 */
export function SafeTriangle() {
  const version = useDemoVersion();
  const [active, setActive] = useState<number | null>(null);
  const [subActive, setSubActive] = useState<number | null>(null);
  const [triangle, setTriangle] = useState<Triangle | null>(null);
  /** The pointer made it to the submenu, so the triangle can go. */
  const [arrived, setArrived] = useState(false);
  const hatch = useId();

  const showNextVersion = useShowNextVersion();
  const auto = useSyncExternalStore(
    subscribePlaysItself,
    playsItself,
    () => false,
  );
  const [pausedIn, setPausedIn] = useState<DemoVersion | null>(null);
  // Picking the other version plays it.
  if (pausedIn && pausedIn !== version) setPausedIn(null);
  const [inView, setInView] = useState(false);
  /** The self-playing cursor. It moves without React, so the menu isn't redrawn. */
  const cursorRef = useRef<SVGSVGElement>(null);
  const cursorAt = useRef<Point | null>(null);
  const [cursorShown, setCursorShown] = useState(false);
  const [pressed, setPressed] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<number | null>(null);
  /** The triangle's tip, while the pointer may be on its way to the submenu. */
  const tip = useRef<Point | null>(null);
  const restTimer = useRef(0);
  /** What's playing now, called on each frame with the ms since the last. */
  const step = useRef<((passed: number) => void) | null>(null);

  /** Boxes of the elements in a slot, relative to the demo. */
  const boxes = (slot: string): Box[] => {
    const root = rootRef.current!;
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

  const activate = (item: number | null) => {
    window.clearTimeout(restTimer.current);
    activeRef.current = item;
    tip.current = null;
    setActive(item);
    setSubActive(null);
    setTriangle(null);
  };

  /**
   * The pointer, real or played, is now at `p`. A played one never rests: on a
   * slow device its next frame can come later than `REST`.
   */
  const moveTo = (p: Point, played = false) => {
    window.clearTimeout(restTimer.current);
    const [menu] = boxes("menu");
    const [submenu] = boxes("submenu");
    const rowAt = (slot: string) => {
      const row = boxes(slot).findIndex((b) => p.y >= b.top && p.y < b.bottom);
      return row === -1 ? null : row;
    };

    // The gap between the two menus counts as the submenu.
    if (
      submenu &&
      p.x >= menu.right &&
      p.x <= submenu.right &&
      p.y >= submenu.top &&
      p.y <= submenu.bottom
    ) {
      tip.current = null;
      setArrived(true);
      setSubActive(rowAt("subitem"));
      return;
    }

    const inMenu = p.x >= menu.left && p.x < menu.right;
    const target = inMenu ? rowAt("item") : null;

    const corners: [Point, Point] | null = submenu && [
      { x: submenu.left, y: submenu.top },
      { x: submenu.left, y: submenu.bottom },
    ];

    setSubActive(null);
    if (target !== activeRef.current) {
      const onItsWay =
        version === "after" &&
        corners &&
        tip.current &&
        inTriangle(p, [tip.current, ...corners]);
      if (onItsWay) {
        if (!played) {
          restTimer.current = window.setTimeout(() => activate(target), REST);
        }
        return;
      }
      activate(target);
    } else if (version === "after" && target !== null && corners) {
      setTriangle([p, ...corners]);
      setArrived(false);
    }
    tip.current = { x: p.x - SLACK, y: p.y };
  };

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

  /**
   * Moves the played cursor, easing in and out. In a straight line, or swinging
   * up or down first, so it enters the menu right at the item it's heading for.
   */
  const glide = (to: Point, ms: number, swing = false) => {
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
      moveTo(p, true);
    });
  };

  /**
   * Goes for an item of a submenu in a straight line, over and over. Before, it
   * loses the submenu halfway and has to take the long way round.
   */
  const play = async () => {
    while (true) {
      const { width, height } = rootRef.current!.getBoundingClientRect();
      placeCursor(cursorAt.current ?? { x: width * 0.7, y: height * 0.6 });
      setPressed(false);
      activate(null);
      await frames(250);
      setCursorShown(true);
      await frames(250);

      await glide(pointIn(boxes("item")[PLAYED.item - 1], 0.6), 600, true);
      await frames(250);
      const start = pointIn(boxes("item")[PLAYED.item], 0.5);
      await glide(start, 300);
      await frames(700);

      const goal = pointIn(boxes("subitem")[PLAYED.subitem], 0.35);
      if (version === "before") {
        // Stops at the menu's edge, where the submenu is already gone.
        const edge = boxes("menu")[0].right - 10;
        const slope = (goal.y - start.y) / (goal.x - start.x);
        await glide({ x: edge, y: start.y + (edge - start.x) * slope }, 450);
        await frames(800);
        await glide(pointIn(boxes("item")[PLAYED.item], 0.85), 350);
        await frames(400);
        await glide(pointIn(boxes("subitem")[0], 0.2), 350);
        await glide(goal, 350);
      } else {
        await glide(goal, 800);
      }

      await frames(400);
      setPressed(true);
      await frames(150);
      setPressed(false);
      await frames(900);
      activate(null);
      await frames(350);
      showNextVersion();
    }
  };

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.5 },
    );
    observer.observe(rootRef.current!);
    return () => observer.disconnect();
  }, []);

  // A new version drops what was playing, so the clock starts it from the top.
  useEffect(
    () => () => {
      step.current = null;
      window.clearTimeout(restTimer.current);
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

  return (
    <div
      ref={rootRef}
      className="relative h-[202px] w-full max-w-[400px]"
      // While it plays by itself, a tap anywhere pauses it, and another resumes.
      onClick={auto ? () => setPausedIn(pausedIn ? null : version) : undefined}
      onPointerMove={(event) => {
        if (auto || event.pointerType === "touch") return;
        const origin = event.currentTarget.getBoundingClientRect();
        moveTo({
          x: event.clientX - origin.left,
          y: event.clientY - origin.top,
        });
      }}
      onPointerLeave={(event) => {
        if (!auto && event.pointerType !== "touch") activate(null);
      }}
      onKeyDown={(event) => {
        if (!auto && event.key === "Escape") activate(null);
      }}
    >
      <ul data-slot="menu" aria-label="Sidebar" className={cn(MENU, "w-[46%]")}>
        {ITEMS.map(({ label, icon: Icon, submenu }, index) => {
          const isActive = active === index;
          const row = cn(ROW, isActive && ROW_ACTIVE);
          const content = (
            <>
              <Icon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{label}</span>
            </>
          );
          return (
            <li key={label} data-slot="item">
              {submenu ? (
                <button
                  type="button"
                  aria-expanded={isActive}
                  className={cn(row, "cursor-default text-left")}
                  // A mouse has opened it by hovering; the keyboard toggles.
                  onClick={(event) => {
                    if (auto) return;
                    activate(isActive && event.detail === 0 ? null : index);
                  }}
                >
                  {content}
                  <ChevronRight
                    className="ml-auto size-3.5 shrink-0"
                    aria-hidden
                  />
                </button>
              ) : (
                <div className={row}>{content}</div>
              )}
              {submenu && (
                // The outer box never moves, so it can be measured mid-fade. A
                // closed one stays to fade out, and to turn back halfway.
                <div
                  data-slot={isActive ? "submenu" : undefined}
                  aria-hidden={!isActive}
                  className={cn(
                    "absolute right-0 left-[calc(46%+4px)]",
                    !isActive && "pointer-events-none",
                  )}
                  // Its first row lines up with the item that opened it.
                  style={{ top: index * 32 }}
                >
                  <ul
                    aria-label={label}
                    className={cn(
                      MENU,
                      "transition-[opacity,translate,filter,visibility] ease-(--ease-out)",
                      isActive
                        ? "duration-150"
                        : "invisible -translate-x-1 opacity-0 blur-[2px] duration-100",
                    )}
                  >
                    {submenu.map((name, subIndex) => {
                      const isSubActive = isActive && subActive === subIndex;
                      return (
                        <li
                          key={name}
                          data-slot={isActive ? "subitem" : undefined}
                          className={cn(
                            ROW,
                            isSubActive && ROW_ACTIVE,
                            isSubActive && pressed && "bg-foreground/12",
                          )}
                        >
                          <span className="truncate">{name}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {triangle && (
        <svg
          aria-hidden
          data-slot="triangle"
          data-arrived={arrived || undefined}
          className="pointer-events-none absolute inset-0 size-full overflow-visible text-blue-500 transition-opacity duration-150 ease-(--ease-out) data-arrived:opacity-0 data-arrived:delay-200 data-arrived:duration-200 starting:opacity-0 dark:text-blue-400"
        >
          <pattern
            id={hatch}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line y2="6" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" />
          </pattern>
          <polygon points={toPoints(triangle)} fill="currentColor" fillOpacity="0.14" />
          <polygon points={toPoints(triangle)} fill={`url(#${hatch})`} />
          {/* Only the sides that lead somewhere: the third is the submenu's edge. */}
          <polyline
            points={toPoints([triangle[1], triangle[0], triangle[2]])}
            fill="none"
            stroke="currentColor"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {auto && (
        <MousePointer2
          ref={cursorRef}
          aria-hidden
          className={cn(
            "pointer-events-none absolute -top-0.5 -left-0.5 size-4 origin-top-left fill-foreground stroke-background [transition:opacity_200ms_var(--ease-out),scale_100ms_var(--ease-out)]",
            !cursorShown && "opacity-0",
            pressed && "scale-90",
          )}
        />
      )}
    </div>
  );
}
