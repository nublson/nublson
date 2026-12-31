"use client";

import { cn } from "@/lib/utils";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from "react";

interface Part {
  component: string;
  source: string;
  /** Read from the element itself when a note opens, so they are always true. */
  styles: [string, string];
  /** Notes to tap on touch screens, where typing three words costs a keyboard. */
  answers: [string, string];
}

const photo = (...answers: Part["answers"]): Part => ({
  component: "Photo",
  source: "photo.tsx:9:5",
  styles: ["border-radius", "height"],
  answers,
});

/** What can take a note. Some are off on purpose, so there is something to say. */
const PARTS = {
  card: {
    component: "TripCard",
    source: "trip-card.tsx:12:5",
    styles: ["padding", "border-radius"],
    answers: ["Softer corners", "More air inside"],
  },
  header: {
    component: "TripHeader",
    source: "trip-header.tsx:8:5",
    styles: ["margin-bottom", "align-items"],
    answers: ["Tighten this", "Too much space"],
  },
  badge: {
    component: "Badge",
    source: "badge.tsx:5:5",
    styles: ["translate", "font-size"],
    answers: ["Center this", "Sits too high"],
  },
  photos: {
    component: "PhotoGrid",
    source: "photo-grid.tsx:14:5",
    styles: ["gap", "height"],
    answers: ["More space", "Make them taller"],
  },
  "photo-1": photo("Make it taller", "Rounder corners"),
  "photo-2": photo("Round this", "Match the others"),
  "photo-3": photo("Make it taller", "Rounder corners"),
  guests: {
    component: "Guests",
    source: "guests.tsx:11:5",
    styles: ["display", "height"],
    answers: ["Overlap less", "Make them bigger"],
  },
  invite: {
    component: "InviteButton",
    source: "invite-button.tsx:7:5",
    styles: ["color", "background-color"],
    answers: ["Hard to read", "More contrast"],
  },
} satisfies Record<string, Part>;

type PartName = keyof typeof PARTS;

/** Where in a part the reader clicked, from 0 to 1, so it holds at any width. */
interface Spot {
  x: number;
  y: number;
}

/** One line of what the agent gets: a name, and its value. */
type Row = [name: string, value: string];

interface Note {
  part: PartName;
  spot: Spot;
  words: string;
  /** Still being written. */
  draft: boolean;
  /** What was read from the part: its box, and its styles as CSS declarations. */
  read: Row[];
}

const BLUE = "bg-blue-600 text-white dark:bg-blue-400 dark:text-[#0b1220]";
const BUBBLE =
  "rounded-[14px] rounded-tl-[3px] px-3 py-1 text-[13px] leading-5 font-medium";
const PRESS =
  "transition-[scale] duration-150 ease-(--ease-out) active:scale-[0.97] motion-reduce:active:scale-none";
/** What a note keeps from the edges of the frame, and its bubble from the rest. */
const EDGE = 8;
const GAP = 4;
/** A part this short would vanish under its note, so the note sits below it. */
const SHORT = 32;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

const toHex = (value: string) =>
  value.replace(
    /rgb\((\d+), (\d+), (\d+)\)/g,
    (_, ...rgb) =>
      `#${rgb
        .slice(0, 3)
        .map((n) => Number(n).toString(16).padStart(2, "0"))
        .join("")}`,
  );

const partIn = (root: HTMLElement, part: PartName) =>
  root.querySelector<HTMLElement>(`[data-part="${part}"]`)!;

/** Its box in the page and two of its styles, as they are right now. */
function readPart(root: HTMLElement, part: PartName): Row[] {
  const element = partIn(root, part);
  const { x, y, width, height } = element.getBoundingClientRect();
  const [left, top, w, h] = [
    x + window.scrollX,
    y + window.scrollY,
    width,
    height,
  ].map(Math.round);
  const style = getComputedStyle(element);
  return [
    ["box", `x ${left}, y ${top}, ${w} × ${h}`],
    ...PARTS[part].styles.map((name, index): Row => [
      index ? "" : "styles",
      `${name}: ${toHex(style.getPropertyValue(name))}`,
    ]),
  ];
}

/** What every part shares: which one is marked, and what pointing at it does. */
const PointingContext = createContext<{
  marked: PartName | null;
  onPoint: (part: PartName, spot: Spot) => void;
  onHover: (part: PartName | null) => void;
}>({ marked: null, onPoint: () => {}, onHover: () => {} });

/**
 * A small interface to point at. A click on any part opens a bubble right there,
 * the reader writes a few words, and the bubble unfolds into what an agent would
 * get: the words, the component, its source, and its real box and styles.
 */
export function LeaveANote() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  /** The note being written, or showing what it carries. */
  const [open, setOpen] = useState<PartName | null>(null);
  const [pointed, setPointed] = useState<PartName | null>(null);
  const [, setWidth] = useState(0);

  // Notes are placed from the parts' boxes, so a new width places them again.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(rootRef.current!);
    return () => observer.disconnect();
  }, []);

  const writing = notes.find((note) => note.draft);
  const marked = writing?.part ?? pointed ?? open;

  /** Closes what is open. Words already written are kept, as a note. */
  const settle = (all: Note[]) =>
    all.flatMap((note) => {
      if (!note.draft) return [note];
      const words = note.words.trim();
      return words ? [{ ...note, words, draft: false }] : [];
    });

  const show = (part: PartName) => {
    const read = readPart(rootRef.current!, part);
    setNotes((all) =>
      settle(all).map((note) =>
        note.part === part ? { ...note, read } : note,
      ),
    );
    setOpen(part);
  };

  const close = () => {
    setNotes(settle);
    setOpen(null);
  };

  const point = (part: PartName, spot: Spot) => {
    if (open === part) return close();
    if (notes.some((note) => note.part === part)) return show(part);
    setNotes((all) => [
      ...settle(all),
      { part, spot, words: "", draft: true, read: [] },
    ]);
    setOpen(part);
  };

  const send = (part: PartName, words: string) => {
    const read = readPart(rootRef.current!, part);
    setNotes((all) =>
      all.map((note) =>
        note.part === part ? { ...note, words, read, draft: false } : note,
      ),
    );
  };

  const focusPart = (part: PartName) =>
    partIn(rootRef.current!, part)
      .querySelector("button")!
      .focus({ preventScroll: true });

  const remove = (part: PartName) => {
    setNotes((all) => all.filter((note) => note.part !== part));
    setOpen(null);
    focusPart(part);
  };

  return (
    <PointingContext value={{ marked, onPoint: point, onHover: setPointed }}>
      <div
        ref={rootRef}
        // Over the stage's padding, so a note can use the whole frame.
        className="relative -mx-6 -my-10 flex justify-center self-stretch px-5 pt-16 pb-18 text-left text-[13px] leading-5"
        onClick={(event) => event.target === event.currentTarget && close()}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !open) return;
          if (writing) return remove(open);
          // Closing turns off "Remove", so the focus can't stay on it.
          (event.target as HTMLElement)
            .closest("[data-slot=note]")
            ?.querySelector("button")
            ?.focus({ preventScroll: true });
          close();
        }}
      >
        <PartBox
          part="card"
          className="w-full max-w-[340px] rounded-[14px] border border-border bg-popover p-4 -outline-offset-1 select-none"
        >
          <PartBox
            part="header"
            className="mb-[30px] flex items-center justify-between rounded-sm"
          >
            <div>
              <p className="text-[15px] font-medium text-foreground">
                Weekend in Porto
              </p>
              <p className="text-xs leading-5 text-subtle-foreground">
                3 days, 12 photos
              </p>
            </div>
            <PartBox
              part="badge"
              labelAtEnd
              className="-translate-y-[5px] rounded-full bg-foreground/6 px-2 py-px text-xs leading-[18px] text-muted-foreground"
            >
              Shared
            </PartBox>
          </PartBox>
          <PartBox part="photos" className="grid grid-cols-3 gap-2 rounded-lg">
            <PartBox
              part="photo-1"
              className="h-[84px] rounded-lg bg-foreground/20"
            />
            <PartBox part="photo-2" className="h-[84px] bg-foreground/30" />
            <PartBox
              part="photo-3"
              className="h-[84px] rounded-lg bg-foreground/14"
            />
          </PartBox>
          <div className="mt-3 flex items-center justify-between">
            <PartBox
              part="guests"
              className="flex h-6 -space-x-[7px] rounded-full"
            >
              {[0, 1, 2].map((guest) => (
                <span
                  key={guest}
                  className="size-6 rounded-full border-2 border-popover bg-[#9e9e9e] dark:bg-[#666666]"
                />
              ))}
            </PartBox>
            <PartBox
              part="invite"
              labelAtEnd
              className="rounded-lg bg-[#171717] px-3 py-[5px] font-medium text-[#636363] dark:bg-[#e5e5e5] dark:text-[#808080]"
            >
              Invite
            </PartBox>
          </div>
        </PartBox>

        {notes.map((note) => (
          <NoteBubble
            key={note.part}
            note={note}
            open={open === note.part}
            onWrite={(words) =>
              setNotes((all) =>
                all.map((other) =>
                  other.part === note.part ? { ...other, words } : other,
                ),
              )
            }
            onSend={(words) => send(note.part, words)}
            onToggle={() => (open === note.part ? close() : show(note.part))}
            onRemove={() => remove(note.part)}
          />
        ))}
      </div>
    </PointingContext>
  );
}

/**
 * A part of the interface, with a button over it. The button sits beside the
 * part's own children, under those that are parts too, so no button holds another.
 */
function PartBox({
  part,
  labelAtEnd,
  className,
  children,
}: {
  part: PartName;
  /** For a part at the right edge, whose label would run out of the frame. */
  labelAtEnd?: boolean;
  className: string;
  children?: ReactNode;
}) {
  const { marked: markedPart, onPoint, onHover } = useContext(PointingContext);
  const marked = markedPart === part;
  const { component } = PARTS[part];

  const point = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    // A key press has no place of its own: the middle, or under the parts that
    // this one holds, where the middle belongs to them.
    const byKey = event.detail === 0;
    const holdsParts =
      event.currentTarget.parentElement!.querySelector("[data-part]");
    onPoint(part, {
      x: byKey ? 0.5 : (event.clientX - box.left) / box.width,
      y: byKey
        ? holdsParts
          ? 1
          : 0.5
        : (event.clientY - box.top) / box.height,
    });
  };

  return (
    <div
      data-part={part}
      className={cn(
        "relative outline-[1.5px] outline-offset-3",
        marked
          ? "outline-blue-600 dark:outline-blue-400"
          : "outline-transparent",
        className,
      )}
    >
      <button
        type="button"
        aria-label={`Leave a note on ${component}`}
        onClick={point}
        onPointerEnter={(event) =>
          event.pointerType !== "touch" && onHover(part)
        }
        onPointerLeave={() => onHover(null)}
        onFocus={(event) =>
          event.currentTarget.matches(":focus-visible") && onHover(part)
        }
        onBlur={() => onHover(null)}
        className="absolute inset-0 cursor-pointer touch-manipulation rounded-[inherit] outline-none"
      />
      {children}
      {marked && (
        <span
          aria-hidden
          data-slot="label"
          className={cn(
            BLUE,
            "pointer-events-none absolute bottom-[calc(100%+7px)] z-10 rounded-sm px-1.5 font-mono text-[11px] leading-4 font-normal tracking-normal whitespace-nowrap",
            labelAtEnd ? "-right-1" : "-left-1",
          )}
        >
          {component}
        </span>
      )}
    </div>
  );
}

/**
 * Below its bubble when it fits there, else above it, and inside the frame.
 * Above, it clears `over` pixels more: the part, when that sits over the bubble.
 */
function attach(
  piece: HTMLElement,
  bubble: HTMLElement,
  frame: HTMLElement,
  over: number,
) {
  const { offsetLeft: left, offsetTop: top, offsetHeight: height } = bubble;
  piece.style.maxWidth = `${frame.clientWidth - 2 * EDGE}px`;
  const room = piece.offsetHeight + GAP + EDGE;
  const above = top + height + room > frame.clientHeight && top - over >= room;
  piece.dataset.side = above ? "above" : "below";
  // With no room on either side, it covers the bubble before it leaves the frame.
  const lowest = frame.clientHeight - EDGE - piece.offsetHeight - top;
  piece.style.top = above ? "auto" : `${Math.min(height + GAP, lowest)}px`;
  piece.style.bottom = above ? `${height + GAP + over}px` : "auto";
  const max = frame.clientWidth - EDGE - piece.offsetWidth;
  piece.style.left = `${clamp(left, EDGE, max) - left}px`;
}

function NoteBubble({
  note: { part, spot, words, draft, read },
  open,
  onWrite,
  onSend,
  onToggle,
  onRemove,
}: {
  note: Note;
  open: boolean;
  onWrite: (words: string) => void;
  onSend: (words: string) => void;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const answersRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const wordsRef = useRef<HTMLButtonElement>(null);
  const cardId = useId();
  const { component, source, answers } = PARTS[part];

  // Its size depends on its words, so it's placed after each render.
  useLayoutEffect(() => {
    const bubble = ref.current!;
    const frame = bubble.offsetParent as HTMLElement | null;
    if (!frame) return;
    const from = frame.getBoundingClientRect();
    const box = partIn(frame, part).getBoundingClientRect();
    const place = (at: number, size: number, max: number) =>
      `${clamp(at, EDGE, max - EDGE - size)}px`;
    const picked = box.left - from.left + spot.x * box.width;
    bubble.style.left = place(picked, bubble.offsetWidth, frame.clientWidth);
    // It grows out of the point that was picked, also when the edge moves it.
    bubble.style.transformOrigin = `${picked - bubble.offsetLeft}px 0`;
    const short = box.height < SHORT;
    bubble.style.top = place(
      box.top - from.top + (short ? box.height + GAP : spot.y * box.height),
      bubble.offsetHeight,
      frame.clientHeight,
    );
    const over = short ? box.height + GAP : 0;
    if (answersRef.current) attach(answersRef.current, bubble, frame, over);
    attach(cardRef.current!, bubble, frame, over);
  });

  const focusField = useCallback((field: HTMLInputElement | null) => {
    // On touch screens the keyboard would come up over the ready answers.
    if (!window.matchMedia?.("(hover: none)").matches)
      field?.focus({ preventScroll: true });
  }, []);

  // Sending takes the field away. The focus moves on to the words it became.
  const wasDraft = useRef(draft);
  useEffect(() => {
    if (wasDraft.current && !draft && open)
      wordsRef.current!.focus({ preventScroll: true });
    wasDraft.current = draft;
  }, [draft, open]);

  const rows: Row[] = [
    ["note", words],
    ["component", component],
    ["source", source],
    ...read,
  ];

  return (
    <div
      ref={ref}
      data-slot="note"
      className={cn(
        "absolute transition-[scale,opacity] duration-200 ease-(--ease-out) starting:scale-90 starting:opacity-0",
        open ? "z-20" : "focus-within:z-10 hover:z-10",
      )}
    >
      {draft ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (words.trim()) onSend(words.trim());
          }}
        >
          <input
            ref={focusField}
            aria-label={`Your note on ${component}`}
            placeholder="What's off?"
            value={words}
            onChange={(event) => onWrite(event.target.value)}
            size={Math.max(10, words.length)}
            maxLength={80}
            dir="auto"
            autoComplete="off"
            enterKeyHint="send"
            className={cn(
              BLUE,
              BUBBLE,
              "field-sizing-content block max-w-[200px] outline-none placeholder:text-current/90 [@media(hover:none)]:text-base",
            )}
          />
        </form>
      ) : (
        <button
          ref={wordsRef}
          type="button"
          dir="auto"
          aria-expanded={open}
          aria-controls={cardId}
          aria-describedby={open ? cardId : undefined}
          onClick={onToggle}
          className={cn(
            BLUE,
            BUBBLE,
            PRESS,
            "relative block origin-top-left cursor-pointer text-left outline-ring outline-offset-2 after:absolute after:-inset-2",
            // Open, the card under it already shows where the focus is.
            open
              ? "max-w-[200px] wrap-break-word outline-none"
              : "max-w-32 truncate focus-visible:outline-2",
          )}
        >
          {words}
        </button>
      )}

      {draft && (
        <div
          ref={answersRef}
          data-slot="answers"
          className="absolute hidden w-max gap-1.5 [@media(hover:none)]:flex"
        >
          {answers.map((answer) => (
            <button
              key={answer}
              type="button"
              onClick={() => onSend(answer)}
              className={cn(
                PRESS,
                "cursor-pointer rounded-full border border-border bg-popover px-3 py-2 text-muted-foreground",
              )}
            >
              {answer}
            </button>
          ))}
        </div>
      )}

      <Unfolding ref={cardRef} id={cardId} open={open && !draft}>
        <div className="flex items-baseline justify-between gap-3 text-xs leading-normal text-subtle-foreground">
          <span>Your agent gets</span>
          <button
            type="button"
            onClick={onRemove}
            className="relative cursor-pointer rounded-xs outline-ring transition-colors after:absolute after:-inset-3 hover:text-foreground focus-visible:outline-2"
          >
            Remove
          </button>
        </div>
        <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 font-mono text-xs leading-[1.65] tracking-normal">
          {rows.map(([name, value], index) => (
            <div key={index} className="contents">
              <dt className="text-subtle-foreground">{name}</dt>
              <dd dir="auto" className="wrap-anywhere text-foreground">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </Unfolding>
    </div>
  );
}

/** What a note carries, unrolled from the edge that touches its bubble. */
function Unfolding({
  ref,
  id,
  open,
  children,
}: {
  ref: Ref<HTMLDivElement>;
  id: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      id={id}
      data-slot="context"
      inert={!open}
      className={cn(
        "absolute w-74 rounded-xl border border-border bg-popover px-3 py-2.5 shadow-lg transition-[clip-path,opacity] ease-(--ease-out)",
        // Out past the edges, or the clip would cut the shadow.
        open
          ? "duration-250 [clip-path:inset(-24px)]"
          : "pointer-events-none opacity-0 duration-150 data-[side=above]:[clip-path:inset(100%_-24px_-24px_-24px)] data-[side=below]:[clip-path:inset(-24px_-24px_100%_-24px)]",
      )}
    >
      {children}
    </div>
  );
}
