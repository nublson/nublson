"use client";

import { cn } from "@/lib/utils";
import { Check, X } from "lucide-react";
import {
  createContext,
  Fragment,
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
 * both. It changes nothing where one version shows, or both do, so a demo can
 * loop the same way in every layout.
 */
export const useShowNextVersion = () => useContext(NextVersionContext);

const VERSIONS: { value: DemoVersion; label: string }[] = [
  { value: "before", label: "Before" },
  { value: "after", label: "After" },
];

/** The verdict on each version, as an icon in a circle. */
const MARKS = {
  before: {
    name: "Wrong",
    icon: <X />,
    className: "bg-muted text-muted-foreground",
  },
  after: {
    name: "Right",
    icon: <Check />,
    className: "bg-foreground text-background",
  },
};
const SIDES = ["before", "after"] as const;

/**
 * How a demo is shown: `switch` flips between before and after, `pair` puts
 * wrong beside right, and `plain` is for a demo with nothing to compare. On
 * phones, `switch` and `pair` both show one version at a time, over its mark.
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

/** Which version a frame shows, and how a demo flips it. */
function useVersion() {
  const [version, setVersion] = useState<DemoVersion>("before");
  const showNext = useCallback(
    () => setVersion((shown) => (shown === "before" ? "after" : "before")),
    [],
  );
  return { version, setVersion, showNext };
}

interface PickerProps {
  version: DemoVersion;
  onPick: (version: DemoVersion) => void;
  className?: string;
}

/** Picks the version a frame shows, in words. */
function VersionSwitch({
  version,
  onPick,
  onPickAgain,
  className,
}: PickerProps & { onPickAgain: () => void }) {
  const name = useId();
  return (
    <div className={cn("flex justify-center p-2", className)}>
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
              onChange={() => onPick(value)}
              onClick={() => version === value && onPickAgain()}
              autoComplete="off"
              // Covers the label, and 44px tall to the touch without growing the bar.
              className="absolute -top-2 left-0 h-11 w-full cursor-pointer appearance-none outline-none"
            />
            {label}
          </label>
        ))}
      </div>
    </div>
  );
}

/** The mark of the version a frame shows on phones. A tap flips to the other. */
function MarkButton({ version, onPick }: PickerProps) {
  const other = version === "before" ? "after" : "before";
  return (
    <div className="flex h-12 items-center justify-center sm:hidden">
      <button
        type="button"
        aria-label={`Show the ${MARKS[other].name.toLowerCase()} version`}
        onClick={() => onPick(other)}
        className="grid size-11 cursor-pointer place-items-center rounded-full outline-ring focus-visible:outline-2"
      >
        <Mark side={version} />
      </button>
    </div>
  );
}

/**
 * The demo above its Before/After switch. It stays mounted when the version
 * changes, so a reader can compare both from the same state. It starts on
 * "before": the reader meets the problem first, then the detail that fixes it.
 * Picking the version already shown starts the demo over.
 */
function SwitchStage({ height, children }: StageProps) {
  const { version, setVersion, showNext } = useVersion();
  const [restarts, setRestarts] = useState(0);

  return (
    <div className={FRAME}>
      <NextVersionContext value={showNext}>
        <Stage version={version} height={height}>
          <Fragment key={restarts}>{children}</Fragment>
        </Stage>
      </NextVersionContext>
      <VersionSwitch
        version={version}
        onPick={setVersion}
        onPickAgain={() => setRestarts(restarts + 1)}
        className="max-sm:hidden"
      />
      <MarkButton version={version} onPick={setVersion} />
    </div>
  );
}

/**
 * Both versions of a demo at once, the wrong one ("before") beside the right
 * one ("after"), each marked by an icon. The demo renders twice with separate
 * state, so it must not use fixed ids. Each half is about 270px wide, so a demo
 * that needs more room fits `switch` better. On phones only one shows at a time,
 * with its mark, which a tap flips; a demo that plays by itself goes from wrong to
 * right, since the hidden one waits its turn.
 */
function PairStage({ height, children }: StageProps) {
  const { version, setVersion, showNext } = useVersion();

  return (
    <div className={cn(FRAME, "grid sm:grid-cols-2")}>
      <NextVersionContext value={showNext}>
        {SIDES.map((side) => (
          <div
            key={side}
            role="group"
            aria-label={MARKS[side].name}
            className={cn("flex flex-col", side !== version && "max-sm:hidden")}
          >
            <Stage version={side} height={height}>
              {children}
            </Stage>
            <div className="mt-auto flex h-12 items-center justify-center max-sm:hidden">
              <Mark side={side} />
            </div>
          </div>
        ))}
      </NextVersionContext>
      <MarkButton version={version} onPick={setVersion} />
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

/** A version's verdict. It says it without words, so its place has to name it. */
function Mark({ side }: { side: DemoVersion }) {
  const { icon, className } = MARKS[side];
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-5 place-items-center rounded-full [&_svg]:size-3 [&_svg]:stroke-3",
        className,
      )}
    >
      {icon}
    </span>
  );
}
