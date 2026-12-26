"use client";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import { useDemoVersion, type DemoVersion } from "./demo-stage";
import {
  boxesIn,
  pointIn,
  usePlayedCursor,
  type Hand,
} from "./use-played-cursor";

const EMAIL = "hi@example.com";
const TEXT_PX = { before: 13, after: 16 };
/** iPhones zoom in on a smaller field until its text is this size. */
const READABLE_PX = 16;
/** The keyboard and the zoom move as one, with the curve of iOS's sheets. */
const MOVE = "duration-350 ease-[cubic-bezier(0.32,0.72,0,1)]";
const KEYS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

const FIELD =
  "mt-1.5 flex h-9 w-full items-center rounded-lg border border-input px-2.5 text-foreground dark:bg-input/30";

/**
 * A field on a phone. Before, its text is 13px, so tapping it zooms the page in,
 * and closing the keyboard leaves it zoomed. After, the text is 16px and the
 * page keeps its scale.
 *
 * On touch screens the field is real, and an iPhone zooms the article itself.
 * Elsewhere nothing would zoom, so a drawn phone plays it.
 */
export function InputZoom() {
  return (
    <>
      <div className="w-full max-w-[280px] [@media(hover:hover)]:hidden">
        <RealField />
      </div>
      <div className="w-full max-w-[280px] [@media(hover:none)]:hidden">
        <DrawnPhone />
      </div>
    </>
  );
}

/** The field's name, and the size its text is set in. */
function Label({ version }: { version: DemoVersion }) {
  return (
    <span className="mt-4 flex items-center gap-1.5 text-foreground">
      Email
      <span className="rounded-sm bg-blue-500/14 px-1 text-[11px] leading-4 text-blue-600 tabular-nums dark:text-blue-400">
        {TEXT_PX[version]}px
      </span>
    </span>
  );
}

function RealField() {
  const version = useDemoVersion();
  return (
    <div className="rounded-2xl border border-border bg-popover p-5 text-left text-[13px] leading-5">
      <p className="text-base font-medium text-foreground">Tap the field</p>
      <p className="text-muted-foreground">
        {version === "before"
          ? "On an iPhone, the page zooms in."
          : "On an iPhone, the page stays still."}
      </p>
      <label>
        <Label version={version} />
        <input
          // A new field per version, so the keyboard closes between them.
          key={version}
          type="email"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="you@example.com"
          onKeyDown={({ key, currentTarget }) =>
            key === "Enter" && currentTarget.blur()
          }
          className={cn(
            FIELD,
            "outline-none placeholder:text-muted-foreground focus:border-ring",
          )}
          style={{ fontSize: TEXT_PX[version] }}
        />
      </label>
    </div>
  );
}

function DrawnPhone() {
  const version = useDemoVersion();
  const idle = { version, typing: false, zoomed: false, typed: 0 };
  const [state, setState] = useState(idle);
  // The other version starts from an untouched page.
  if (state.version !== version) setState(idle);
  const { typing, zoomed, typed } = state;

  const rootRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLButtonElement>(null);

  const focusField = () => {
    // The zoom grows from the field, so it's the field that stays in place.
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = fieldRef.current!;
    pageRef.current!.style.transformOrigin = `${offsetLeft + offsetWidth / 2}px ${offsetTop + offsetHeight / 2}px`;
    setState((now) => ({
      ...now,
      typing: true,
      zoomed: TEXT_PX[version] < READABLE_PX,
    }));
  };
  const typeLetter = () =>
    setState((now) => ({ ...now, typed: Math.min(now.typed + 1, EMAIL.length) }));
  const closeKeyboard = () => setState((now) => ({ ...now, typing: false }));

  /** Taps the field, types, and closes the keyboard. */
  const script = async ({ wait, glide, press }: Hand) => {
    const tap = async (slot: string, across: number) => {
      await glide(pointIn(boxesIn(rootRef.current!, slot)[0], across), 700);
      await wait(250);
      press(true);
      await wait(150);
      press(false);
    };
    setState(idle);
    await wait(600);
    // Off to the side, so the finger doesn't cover what's typed.
    await tap("field", 0.8);
    focusField();
    await wait(700);
    for (let letter = 0; letter < EMAIL.length; letter++) {
      typeLetter();
      await wait(80);
    }
    await wait(400);
    await tap("done", 0.5);
    closeKeyboard();
    await wait(1400);
    // Back out before the version flips, so only the text's size changes then.
    setState(idle);
    await wait(600);
  };
  const { auto, pressed, togglePause, cursor } = usePlayedCursor(rootRef, {
    script,
    onMove: () => {},
    fingertip: true,
    playsOn: "mouse",
  });

  // With reduced motion it waits for a click, then types once the page is still.
  useEffect(() => {
    if (auto || !typing || typed === EMAIL.length) return;
    const timer = setTimeout(typeLetter, typed ? 80 : 600);
    return () => clearTimeout(timer);
  }, [auto, typing, typed]);

  return (
    <div
      ref={rootRef}
      className="relative h-[340px] text-left text-[13px] leading-5 select-none"
      // While it plays by itself, a click anywhere pauses it, and another resumes.
      onClick={auto ? togglePause : undefined}
    >
      {/* The lower part of a phone: its sides fade out toward the top. */}
      <div
        inert={auto}
        className="h-full rounded-b-[2.25rem] border-x border-b border-foreground/20 bg-muted p-1.5 pt-0 mask-t-from-85% mask-t-to-100%"
      >
        <div className="relative h-full overflow-hidden rounded-b-[1.85rem] bg-popover">
          <div
            ref={pageRef}
            data-slot="page"
            className={cn("px-5 pt-12 transition-transform", MOVE)}
            style={{
              transform: `scale(${zoomed ? READABLE_PX / TEXT_PX[version] : 1})`,
            }}
          >
            <p className="text-base font-medium text-foreground">Stay in touch</p>
            <p className="text-muted-foreground">One short letter a month.</p>
            <Label version={version} />
            <button
              ref={fieldRef}
              type="button"
              data-slot="field"
              aria-label="Email"
              onClick={focusField}
              className={cn(
                FIELD,
                "cursor-text outline-ring transition-colors duration-150 focus-visible:outline-2",
                typing && "border-ring",
              )}
              style={{ fontSize: TEXT_PX[version] }}
            >
              {EMAIL.slice(0, typed)}
              {/* It takes no room, so the hint stays put when it shows. */}
              {typing && (
                <span className="-mr-0.5 h-[1.2em] w-0.5 rounded-full bg-blue-500" />
              )}
              {!typed && (
                <span className="text-muted-foreground">you@example.com</span>
              )}
            </button>
            <span aria-hidden className={cn(buttonVariants(), "mt-3 w-full")}>
              Subscribe
            </span>
          </div>

          <div
            inert={!typing}
            data-slot="keyboard"
            className={cn(
              "absolute inset-x-0 bottom-0 flex flex-col gap-1.5 bg-[color-mix(in_oklab,var(--popover),var(--foreground)_10%)] px-1.5 pt-2 pb-4 text-foreground",
              "transition-[translate,visibility]",
              MOVE,
              !typing && "invisible translate-y-full",
            )}
          >
            {KEYS.map((row) => (
              <div key={row} aria-hidden className="flex justify-center gap-1">
                {[...row].map((key) => (
                  <span
                    key={key}
                    className="grid h-7 w-[calc(10%-4px)] place-items-center rounded-[5px] bg-foreground/10 text-xs"
                  >
                    {key}
                  </span>
                ))}
              </div>
            ))}
            <div className="flex gap-1">
              <span
                aria-hidden
                className="grid h-7 flex-1 place-items-center rounded-[5px] bg-foreground/10 text-xs"
              >
                space
              </span>
              <button
                type="button"
                data-slot="done"
                onClick={() => {
                  closeKeyboard();
                  fieldRef.current!.focus({ preventScroll: true });
                }}
                className={cn(
                  "h-7 w-16 cursor-pointer rounded-[5px] bg-foreground text-xs font-medium text-background outline-ring transition-[scale] duration-150 ease-(--ease-out) focus-visible:outline-2 active:scale-[0.97]",
                  pressed && typing && "scale-[0.97]",
                )}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>

      {cursor}
    </div>
  );
}
