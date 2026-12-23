"use client";

import { useSnowOn } from "@/lib/snow/preference";
import { useEffect, useRef } from "react";

const CANVAS = "pointer-events-none left-0 top-0 print:hidden";

/**
 * Seasonal snow: flakes behind the page, and banks along the bottom of the
 * window and on the first `[data-snow-ledge]` that can be swept, rolled into
 * snowballs and stacked into a snowman. The engine only loads when it's on.
 */
export function HolidaySnow() {
  const on = useSnowOn();
  const back = useRef<HTMLCanvasElement>(null);
  const ledge = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!on) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    import("@/lib/snow/engine")
      .then(({ startSnow }) => {
        if (cancelled || !back.current || !ledge.current || !front.current) {
          return;
        }
        stop = startSnow({
          back: back.current,
          ledge: ledge.current,
          front: front.current,
        });
      })
      // Decoration only: if its chunk fails to load, the page is fine without.
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [on]);

  if (!on) return null;

  return (
    <div aria-hidden data-snow className="contents">
      <canvas ref={back} className={`${CANVAS} fixed -z-10`} />
      <canvas ref={ledge} className={`${CANVAS} absolute z-30 hidden`} />
      <canvas ref={front} className={`${CANVAS} fixed z-40`} />
    </div>
  );
}
