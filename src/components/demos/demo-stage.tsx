"use client";

import { cn } from "@/lib/utils";
import { Check, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useState,
  type ReactNode,
} from "react";

/** Which side of the comparison a demo shows: without the detail, or with it. */
export type DemoVersion = "before" | "after";

const DemoVersionContext = createContext<DemoVersion>("before");

/** The version the reader picked on the frame around this demo. */
export const useDemoVersion = () => useContext(DemoVersionContext);

const NextVersionContext = createContext(() => {});

/**
 * Flips the frame to its other version, for a demo that plays by itself through
 * both. It does nothing in a layout that shows one version, so a demo can loop
 * the same way in all of them.
 */
export const useShowNextVersion = () => useContext(NextVersionContext);

const VERSIONS: { value: DemoVersion; label: string }[] = [
  { value: "before", label: "Before" },
  { value: "after", label: "After" },
];

/**
 * How a demo is shown: `switch` flips between before and after, `pair` puts
 * wrong beside right, and `plain` is for a demo with nothing to compare.
 */
export type DemoLayout = "switch" | "pair" | "plain";

/** The frame every layout sits in, over a canvas-like dot grid. */
const FRAME =
  "overflow-hidden rounded-[10px] border border-border bg-[radial-gradient(color-mix(in_oklab,var(--foreground)_14%,transparent)_1px,transparent_1px)] bg-size-[16px_16px] bg-center";

interface StageProps {
  /** The stage's height in pixels; it fits the demo when omitted. */
  height?: number;
  children: ReactNode;
}

const LAYOUTS = { switch: SwitchStage, pair: PairStage, plain: PlainStage };

/**
 * The frame any article's demo plays in. A demo that compares reads which
 * version to be with `useDemoVersion`, so it works in every layout.
 */
export function DemoStage({
  layout,
  ...props
}: StageProps & { layout: DemoLayout }) {
  const Layout = LAYOUTS[layout];
  return <Layout {...props} />;
}

/** Where one version of a demo plays. */
function Stage({
  version,
  height,
  children,
}: StageProps & { version: DemoVersion }) {
  return (
    <div
      style={{ height }}
      className={cn(
        "flex flex-col items-center justify-center overflow-hidden px-6",
        !height && "min-h-56 py-10",
      )}
    >
      <DemoVersionContext value={version}>{children}</DemoVersionContext>
    </div>
  );
}

/**
 * The demo above its Before/After switch. It stays mounted when the version
 * changes, so a reader can compare both from the same state. It starts on
 * "before": the reader meets the problem first, then the detail that fixes it.
 */
function SwitchStage({ height, children }: StageProps) {
  const [version, setVersion] = useState<DemoVersion>("before");
  const name = useId();
  const showNext = useCallback(
    () => setVersion((shown) => (shown === "before" ? "after" : "before")),
    [],
  );

  return (
    <div className={FRAME}>
      <NextVersionContext value={showNext}>
        <Stage version={version} height={height}>
          {children}
        </Stage>
      </NextVersionContext>
      <div className="flex justify-center p-2">
        {/* Native radios: Radix's select on a timer that a quick arrow key outruns. */}
        <div
          role="radiogroup"
          aria-label="Demo version"
          className="relative grid grid-cols-2 rounded-lg bg-muted p-0.5"
        >
          <span
            aria-hidden
            className={cn(
              "absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-background shadow-xs transition-transform duration-200 ease-out dark:bg-input",
              version === "after" && "translate-x-full",
            )}
          />
          {VERSIONS.map(({ value, label }) => (
            <label
              key={value}
              className="relative flex h-7 items-center justify-center rounded-md px-3.5 text-[13px] leading-5 font-medium text-muted-foreground outline-ring transition-colors duration-200 select-none hover:text-foreground has-checked:text-foreground has-focus-visible:outline-2"
            >
              <input
                type="radio"
                name={name}
                value={value}
                checked={version === value}
                onChange={() => setVersion(value)}
                autoComplete="off"
                // Covers the label, and 44px tall to the touch without growing the bar.
                className="absolute -top-2 left-0 h-11 w-full cursor-pointer appearance-none outline-none"
              />
              {label}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Both versions of a demo at once, the wrong one ("before") beside the right
 * one ("after"), each marked by an icon. The demo renders twice with separate
 * state, so it must not use fixed ids. On phones the two stack, since half
 * the screen is too narrow to try most demos in.
 */
function PairStage({ height, children }: StageProps) {
  return (
    <div className={cn(FRAME, "grid sm:grid-cols-2")}>
      <div role="group" aria-label="Wrong" className="flex flex-col">
        <Stage version="before" height={height}>
          {children}
        </Stage>
        <Mark className="bg-muted text-muted-foreground">
          <X />
        </Mark>
      </div>
      <div role="group" aria-label="Right" className="flex flex-col">
        <Stage version="after" height={height}>
          {children}
        </Stage>
        <Mark className="bg-foreground text-background">
          <Check />
        </Mark>
      </div>
    </div>
  );
}

/** A demo on its own. One that can compare shows its finished version. */
function PlainStage(props: StageProps) {
  return (
    <div className={FRAME}>
      <Stage version="after" {...props} />
    </div>
  );
}

/** The verdict under a version, in a bar as tall as the Before/After switch's. */
function Mark({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden
      className="mt-auto flex h-12 items-center justify-center"
    >
      <span
        className={cn(
          "grid size-5 place-items-center rounded-full [&_svg]:size-3 [&_svg]:stroke-3",
          className,
        )}
      >
        {children}
      </span>
    </div>
  );
}
