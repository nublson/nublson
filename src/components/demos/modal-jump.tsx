"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { useDemoVersion, type DemoVersion } from "./demo-stage";
import {
  boxesIn,
  pointIn,
  usePlayedCursor,
  type Hand,
} from "./use-played-cursor";

/** Photos, as shades of the foreground. */
const PHOTOS = [
  "bg-foreground/8",
  "bg-foreground/14",
  "bg-foreground/6",
  "bg-foreground/12",
  "bg-foreground/5",
  "bg-foreground/10",
  "bg-foreground/7",
  "bg-foreground/9",
  "bg-foreground/15",
  "bg-foreground/11",
  "bg-foreground/6",
  "bg-foreground/13",
  "bg-foreground/5",
  "bg-foreground/10",
  "bg-foreground/8",
];

/** The site's button moves down 1px, or not at all if it opens something. */
const PRESS =
  "transition-[scale] duration-150 ease-(--ease-out) active:not-aria-[haspopup]:translate-y-0";

/** Waits for the modal to fade out, then changes at once. */
const AFTER_FADE = "duration-0 delay-150";

/**
 * A page whose button opens a modal, which stops the page from scrolling, so
 * its scrollbar goes away. Before, the page widens into the space it leaves.
 * After, that space is kept, as `scrollbar-gutter: stable` does, and hatched to
 * show it.
 *
 * The scrollbar is drawn, 15px wide like a classic one: a Mac's or a phone's own
 * floats over the page and takes no space, so there would be nothing to see.
 */
export function ModalJump() {
  const version = useDemoVersion();
  const [openIn, setOpenIn] = useState<DemoVersion | null>(null);
  // Picking the other version starts it from a closed modal.
  if (openIn && openIn !== version) setOpenIn(null);
  const open = openIn === version;
  const title = useId();

  const rootRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  /** What to focus once the modal has opened or closed, when the reader did it. */
  const focusNext = useRef<HTMLButtonElement | null>(null);

  const toggle = (opens: boolean) => {
    focusNext.current = opens ? doneRef.current : triggerRef.current;
    setOpenIn(opens ? version : null);
  };
  useEffect(() => {
    focusNext.current?.focus({ preventScroll: true });
    focusNext.current = null;
  }, [open]);

  const placeThumb = () => {
    const { scrollTop, scrollHeight, clientHeight } = pageRef.current!;
    const thumb = thumbRef.current!;
    thumb.style.height = `${(clientHeight / scrollHeight) * 100}%`;
    thumb.style.top = `${(scrollTop / scrollHeight) * 100}%`;
  };
  useEffect(placeThumb, []);

  const dragThumb = (event: PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { scrollHeight, clientHeight } = pageRef.current!;
    pageRef.current!.scrollTop +=
      event.movementY * (scrollHeight / clientHeight);
  };

  /** Opens the modal, looks at the page behind it, and closes it. */
  const script = async ({ wait, glide, press }: Hand) => {
    const click = async (slot: string) => {
      await glide(pointIn(boxesIn(rootRef.current!, slot)[0], 0.5), 700);
      await wait(300);
      press(true);
      await wait(150);
      press(false);
    };
    setOpenIn(null);
    await wait(500);
    await click("trigger");
    setOpenIn(version);
    await wait(1200);
    await click("done");
    setOpenIn(null);
    await wait(1200);
  };
  const { auto, pressed, togglePause, cursor } = usePlayedCursor(rootRef, {
    script,
    onMove: () => {},
  });

  return (
    <div
      ref={rootRef}
      className="relative h-72 w-full max-w-[480px] text-left text-[13px] leading-5"
      // While it plays by itself, a tap anywhere pauses it, and another resumes.
      onClick={auto ? togglePause : undefined}
      onKeyDown={(event) => {
        if (open && !auto && event.key === "Escape") toggle(false);
      }}
    >
      <div className="flex h-full overflow-hidden rounded-[10px] border border-border bg-popover shadow-xs">
        <div className="relative min-w-0 flex-1">
          <div
            ref={pageRef}
            role="region"
            aria-label="Album"
            tabIndex={0}
            inert={open}
            onScroll={placeThumb}
            className={cn(
              "h-full outline-ring [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 [&::-webkit-scrollbar]:hidden",
              open || auto ? "overflow-hidden" : "overflow-y-auto",
            )}
          >
            {/* The photos fade out under it. No z-index, or it would cover the modal. */}
            <div className="sticky top-0 flex items-center justify-between bg-popover px-4 pt-4 pb-2 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-2 after:bg-linear-to-b after:from-popover after:to-transparent">
              <div>
                <p className="font-medium text-foreground">Summer album</p>
                <p className="text-xs leading-4 text-subtle-foreground">
                  {PHOTOS.length} photos
                </p>
              </div>
              <Button
                ref={triggerRef}
                data-slot="trigger"
                size="sm"
                aria-haspopup="dialog"
                onClick={() => !auto && toggle(true)}
                className={cn(
                  PRESS,
                  !auto && "active:scale-[0.97]",
                  pressed && !open && "scale-[0.97]",
                )}
              >
                Share
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-2 px-4 pt-2 pb-4">
              {PHOTOS.map((shade, index) => (
                <div key={index} className={cn("h-20 rounded-md", shade)} />
              ))}
            </div>
          </div>

          {/* It stays to fade out. Closed, it can't be reached. */}
          <div
            inert={!open}
            className={cn(
              "absolute inset-0 grid place-items-center bg-background/50 transition-opacity ease-(--ease-out)",
              open ? "duration-200" : "pointer-events-none opacity-0 duration-150",
            )}
            onClick={(event) => {
              if (!auto && event.target === event.currentTarget) toggle(false);
            }}
          >
            <div
              role="dialog"
              aria-labelledby={title}
              className={cn(
                "w-60 rounded-[10px] border border-border bg-popover p-3 shadow-lg transition-[scale] ease-(--ease-out)",
                open ? "duration-200" : "scale-96 duration-150",
              )}
            >
              <p id={title} className="font-medium text-foreground">
                Share this album
              </p>
              <p className="mt-0.5 text-muted-foreground">
                Anyone with the link can see it.
              </p>
              <div className="mt-3 flex justify-end">
                <Button
                  ref={doneRef}
                  data-slot="done"
                  size="sm"
                  onClick={() => !auto && toggle(false)}
                  className={cn(
                    PRESS,
                    !auto && "active:scale-[0.97]",
                    pressed && open && "scale-[0.97]",
                  )}
                >
                  Done
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* It goes at once, and comes back when the modal is gone, so the page's
            jump doesn't take the fading modal with it. */}
        <div
          aria-hidden
          data-slot="gutter"
          className={cn(
            "relative w-[15px] shrink-0 overflow-hidden",
            open
              ? version === "before" && "w-0"
              : cn("bg-foreground/5 transition-[width,background-color]", AFTER_FADE),
          )}
        >
          <div
            data-slot="kept"
            className={cn(
              "absolute inset-0 bg-current/14 bg-[repeating-linear-gradient(-45deg,color-mix(in_oklab,currentColor_55%,transparent)_0_2px,transparent_2px_6px)] text-blue-500 transition-opacity ease-(--ease-out) dark:text-blue-400",
              open && version === "after" ? "duration-200" : "opacity-0 duration-150",
            )}
          />
          <div
            ref={thumbRef}
            data-slot="thumb"
            className={cn(
              "absolute inset-x-0 p-[3px]",
              open ? "invisible" : cn("transition-[visibility]", AFTER_FADE),
            )}
            // Or the drag would select the page's text.
            onMouseDown={(event) => event.preventDefault()}
            onPointerDown={(event) => {
              if (!auto) event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={dragThumb}
          >
            <div className="size-full rounded-full bg-foreground/25" />
          </div>
        </div>
      </div>

      {cursor}
    </div>
  );
}
