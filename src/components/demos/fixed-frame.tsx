"use client";

import { cn } from "@/lib/utils";
import { useEffect, useRef, type PointerEvent } from "react";
import { bouncyScroll } from "./bouncy-scroll";
import { useDemoVersion } from "./demo-stage";
import { usePlayedCursor, type Hand } from "./use-played-cursor";

/** How far past an end the played finger pulls. */
const PULL = 100;

/**
 * A page with a thin border around the edges of its window. Before, the border
 * is drawn on the page, so when the page is pulled past an end it goes along and
 * leaves the window's edge bare. After, it's fixed to the window.
 */
export function FixedFrame() {
  const version = useDemoVersion();
  const rootRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const scroller = useRef<ReturnType<typeof bouncyScroll> | null>(null);
  /** Where the page and the hand would meet, while the page is held. */
  const held = useRef<number | null>(null);

  // The page moves without React, so it isn't redrawn.
  useEffect(() => {
    const page = pageRef.current!;
    const frame = frameRef.current!;
    const scroll = bouncyScroll(viewRef.current!, page, (top, past) => {
      page.style.transform = `translateY(${-top}px)`;
      frame.style.setProperty("--past", `${-past}px`);
    });
    scroller.current = scroll;
    return scroll.stop;
  }, []);

  const hold = (y: number) => {
    held.current = scroller.current!.at() + y;
    scroller.current!.pullTo(scroller.current!.at());
  };
  const moveTo = (y: number) => {
    if (held.current !== null) scroller.current!.pullTo(held.current - y);
  };
  const letGo = () => {
    if (held.current === null) return;
    held.current = null;
    scroller.current!.letGo();
  };

  /** Swipes down past the top, then up past the bottom. */
  const script = async ({ wait, glide, press }: Hand) => {
    const { clientWidth, clientHeight } = rootRef.current!;
    const x = clientWidth * 0.7;
    const swipe = async (from: number, by: number) => {
      await glide({ x, y: from }, 600);
      await wait(200);
      press(true);
      hold(from);
      await wait(150);
      await glide({ x, y: from + by }, 900);
      await wait(300);
      press(false);
      letGo();
      await wait(900);
    };
    // Picking a version can drop a swipe halfway.
    letGo();
    await wait(300);
    const { at, end } = scroller.current!;
    await swipe(56, Math.max(at(), 0) + PULL);
    await swipe(clientHeight - 24, -(end() + PULL));
  };
  const { auto, togglePause, cursor } = usePlayedCursor(rootRef, {
    script,
    onMove: ({ y }) => moveTo(y),
    fingertip: true,
  });

  const grab = (event: PointerEvent) => {
    if (auto || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    hold(event.clientY);
  };

  return (
    <div
      ref={rootRef}
      className="relative h-72 w-full max-w-[480px] text-left text-[13px] leading-5"
      // While it plays by itself, a tap anywhere pauses it, and another resumes.
      onClick={auto ? togglePause : undefined}
    >
      <div className="flex h-full flex-col overflow-hidden rounded-[10px] border border-border bg-muted shadow-xs">
        <div aria-hidden className="flex h-8 shrink-0 items-center gap-1.5 px-3">
          <span className="size-2 rounded-full bg-foreground/15" />
          <span className="size-2 rounded-full bg-foreground/15" />
          <span className="size-2 rounded-full bg-foreground/15" />
        </div>
        <div
          ref={viewRef}
          role="region"
          aria-label="Framed page"
          tabIndex={0}
          className={cn(
            "relative min-h-0 flex-1 overflow-hidden bg-popover outline-ring select-none focus-visible:outline-2 focus-visible:-outline-offset-2",
            !auto && "cursor-grab touch-none active:cursor-grabbing",
          )}
          onPointerDown={grab}
          onPointerMove={(event) => !auto && moveTo(event.clientY)}
          onLostPointerCapture={letGo}
        >
          {/* A set height, so it scrolls as far at every width. */}
          <div ref={pageRef} data-slot="page" className="flex h-[364px] flex-col gap-3 p-8">
            <p className="text-base font-medium text-foreground">A slow morning</p>
            <p className="text-muted-foreground">
              Coffee first, then the long way to the river, before the city
              wakes up.
            </p>
            <div className="min-h-0 flex-1 rounded-md bg-foreground/10" />
            <p className="text-muted-foreground">
              By nine the light is flat again, and it&apos;s time to go home.
            </p>
          </div>
          {/* Its shadow hides the page outside the border. */}
          <div
            ref={frameRef}
            aria-hidden
            data-slot="frame"
            className="pointer-events-none absolute inset-2.5 rounded-md border border-foreground/40 shadow-[0_0_0_2rem_var(--popover)]"
            style={
              version === "before"
                ? { transform: "translateY(var(--past, 0px))" }
                : undefined
            }
          />
        </div>
      </div>

      {cursor}
    </div>
  );
}
