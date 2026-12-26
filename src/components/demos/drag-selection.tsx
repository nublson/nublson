"use client";

import { cn } from "@/lib/utils";
import { MoveHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useDemoVersion } from "./demo-stage";
import {
  boxesIn,
  pointIn,
  usePlayedCursor,
  type Hand,
  type Point,
} from "./use-played-cursor";

const NOTES = [
  { title: "Bread", preview: "Feed the starter the night before" },
  { title: "Sunday", preview: "Market first, then the long walk" },
  { title: "Film list", preview: "Perfect Days, Paterson, Past Lives" },
  { title: "Balcony", preview: "Basil needs more sun than mint" },
  { title: "Gifts", preview: "A film camera, the blue teapot" },
];
const OPEN_NOTE = [
  "Feed the starter the night before. It's ready when a spoonful floats.",
  "Fold it every half hour, then let it rest until it doubles.",
  "Bake it until the crust is dark.",
];

/** How wide the list can be, in percent of the demo. */
const MIN = 25;
const MAX = 60;
const START = 40;
/** The list's width, leaving half of the handle's. */
const listWidth = (percent: number) => `calc(${percent}% - 6px)`;

const PANEL =
  "h-full overflow-hidden rounded-[10px] border border-border bg-popover shadow-xs";

/** Text whose words can be measured, to highlight them as a selection would. */
const Words = ({ children }: { children: string }) =>
  children.split(" ").map((word, index) => (
    <span
      key={index}
      data-slot="word"
      className="data-highlighted:bg-blue-500/30"
    >
      {word}{" "}
    </span>
  ));

/**
 * A notes app with a handle between its list and the open note. Before, the
 * browser takes the drag for a selection and paints the text it passes over.
 * After, selecting is off for the whole page from the press to the release,
 * and back on right after, since people still want to copy text.
 */
export function DragSelection() {
  const version = useDemoVersion();
  const [dragging, setDragging] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  /** Kept out of React's state, so a drag moves the panels without a redraw. */
  const width = useRef(START);
  /** Ends the drag in progress. */
  const release = useRef<(() => void) | null>(null);
  /** Whether the played cursor is holding the handle. */
  const held = useRef(false);

  const resizeTo = (percent: number) => {
    width.current = Math.min(Math.max(percent, MIN), MAX);
    listRef.current!.style.width = listWidth(width.current);
    handleRef.current!.ariaValueNow = String(Math.round(width.current));
  };
  const dragTo = (x: number) =>
    resizeTo((x / rootRef.current!.clientWidth) * 100);

  const startDrag = (event: PointerEvent) => {
    if (auto || event.button !== 0) return;
    const { left } = rootRef.current!.getBoundingClientRect();
    // Held where it was grabbed, so it doesn't jump to the pointer.
    const handle = handleRef.current!.getBoundingClientRect();
    const grabbedAt = event.clientX - (handle.left + handle.right) / 2;
    const page = document.documentElement.style;
    // The fix. "Before" opts its own text out of it, so its drag still selects
    // but the article around it stays clean.
    page.setProperty("user-select", "none");
    page.setProperty("-webkit-user-select", "none");
    page.setProperty("cursor", "col-resize");
    setDragging(true);

    const listeners = new AbortController();
    const { signal } = listeners;
    const end = () => {
      listeners.abort();
      release.current = null;
      page.removeProperty("user-select");
      page.removeProperty("-webkit-user-select");
      page.removeProperty("cursor");
      setDragging(false);
    };
    release.current = end;
    window.addEventListener(
      "pointermove",
      (e) => dragTo(e.clientX - grabbedAt - left),
      { signal },
    );
    window.addEventListener("pointerup", end, { signal });
    window.addEventListener("pointercancel", end, { signal });
  };
  useEffect(() => () => release.current?.(), []);

  // What "before" selected must not look like "after" did it.
  useEffect(() => {
    const selection = window.getSelection();
    if (rootRef.current!.contains(selection?.anchorNode ?? null)) {
      selection!.removeAllRanges();
    }
  }, [version]);

  /** Highlights what a selection from the handle to `p` would, or nothing. */
  const highlightTo = (p: Point | null) => {
    const root = rootRef.current!;
    const boxes = boxesIn(root, "word");
    const [list] = boxesIn(root, "list");
    root.querySelectorAll("[data-slot=word]").forEach((word, index) => {
      const box = boxes[index];
      const isPast =
        p &&
        (box.bottom <= p.y || (box.top <= p.y && box.left <= p.x));
      const inList = word.closest("[data-slot=list]") !== null;
      const selected =
        p && (p.x < list.right ? inList && !isPast : !inList && isPast);
      word.toggleAttribute("data-highlighted", Boolean(selected));
    });
  };

  /**
   * Drags the handle out and back, each time a little past where it stops, so
   * it has slowed down by then.
   */
  const script = async ({ wait, glide, hover, press }: Hand) => {
    const { width: across, height } = rootRef.current!.getBoundingClientRect();
    held.current = false;
    highlightTo(null);
    await wait(500);

    for (const end of [
      { x: across * 0.68, y: height * 0.66 },
      { x: across * 0.2, y: height * 0.3 },
    ]) {
      await glide(pointIn(boxesIn(rootRef.current!, "handle")[0], 0.5), 600);
      hover(true);
      await wait(250);
      highlightTo(null);
      held.current = true;
      press(true);
      await wait(200);
      await glide(end, 1300);
      await wait(400);
      held.current = false;
      press(false);
      hover(false);
      await wait(600);
    }
  };
  const { auto, hovering, pressed, togglePause, cursor } = usePlayedCursor(rootRef, {
    script,
    hoverIcon: MoveHorizontal,
    onMove: (p) => {
      if (!held.current) return;
      dragTo(p.x);
      if (version === "before") highlightTo(p);
    },
  });

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative flex h-72 w-full max-w-[520px] text-left text-[13px] leading-5",
        version === "before" && "select-text",
      )}
      // While it plays by itself, a tap anywhere pauses it, and another resumes.
      onClick={auto ? togglePause : undefined}
    >
      <ul
        ref={listRef}
        data-slot="list"
        className={cn(PANEL, "shrink-0 p-1")}
        style={{ width: listWidth(START) }}
      >
        {NOTES.map(({ title, preview }, index) => (
          <li
            key={title}
            className={cn(
              "rounded-md px-2 py-1.5",
              index === 0 && "bg-foreground/6",
            )}
          >
            <p className="truncate text-foreground">
              <Words>{title}</Words>
            </p>
            <p className="truncate text-xs leading-4 text-subtle-foreground">
              <Words>{preview}</Words>
            </p>
          </li>
        ))}
      </ul>

      <div
        ref={handleRef}
        data-slot="handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the list"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={START}
        tabIndex={0}
        onPointerDown={startDrag}
        onKeyDown={(event) => {
          const to = {
            ArrowLeft: width.current - 2,
            ArrowRight: width.current + 2,
            Home: MIN,
            End: MAX,
          }[event.key];
          if (to === undefined) return;
          event.preventDefault();
          resizeTo(to);
        }}
        // Wider to the hand than to the eye.
        className="group relative grid w-3 shrink-0 cursor-col-resize touch-none place-items-center after:absolute after:inset-y-0 after:-inset-x-1.5"
      >
        <span
          className={cn(
            "h-8 w-1 rounded-full transition-[background-color,scale] duration-150 ease-(--ease-out)",
            dragging || pressed
              ? "scale-y-125 bg-foreground/80"
              : "bg-foreground/20 group-hover:bg-foreground/50",
            hovering && !pressed && "bg-foreground/50",
          )}
        />
      </div>

      <div className={cn(PANEL, "min-w-0 flex-1 px-3 py-2.5")}>
        <p className="font-medium text-foreground">
          <Words>{NOTES[0].title}</Words>
        </p>
        {OPEN_NOTE.map((paragraph) => (
          <p key={paragraph} className="mt-1.5 text-muted-foreground">
            <Words>{paragraph}</Words>
          </p>
        ))}
      </div>

      {cursor}
    </div>
  );
}
