import type { TextBox } from "./profiles";

/** A snowball at rest, in a form that fits any screen and can be stored. */
export interface RestingBall {
  /** Where along the ledge, from 0 (left end) to 1. */
  at: number;
  r: number;
  rot: number;
  seed: number;
  /** Fresh snow on top, 0 to 1. */
  cap: number;
  /** Which earlier ball in the list it stands on, or -1. */
  on: number;
  /** How far it leans, and the lean it settles at, in radians. */
  angle: number;
  rest: number;
}

const STORAGE_KEY = "snow:kept";
/** Long enough for one season; next winter starts with fresh snow. */
const KEEP_MS = 45 * 24 * 60 * 60 * 1000;
const MOST_PAGES = 5;
const MOST_BALLS = 24;

const BIG = 13;
const SMALL = 10;
/** Between the centres of the two starters: apart, but clearly a pair. */
const APART = 46;

/**
 * Two loose balls, so there is something to pick up: they show that the snow
 * can be played with. As far right as they fit without covering any text.
 */
export function starters(width: number, texts: TextBox[]): RestingBall[] {
  const covers = (x: number, r: number) =>
    texts.some(
      ({ left, right, gap }) =>
        gap < r * 2 + 4 && x + r + 6 > left && x - r - 6 < right,
    );
  for (let x = width * 0.8; x > BIG * 2; x -= 6) {
    const next = x + APART;
    if (next + SMALL * 2 > width) continue;
    if (covers(x, BIG) || covers(next, SMALL)) continue;
    const ball = { rot: 0, cap: 0, on: -1, angle: 0, rest: 0 };
    return [
      { ...ball, at: x / width, r: BIG, seed: 4127 },
      { ...ball, at: next / width, r: SMALL, seed: 90210 },
    ];
  }
  return [];
}

type Kept = Record<string, { savedAt: number; balls: RestingBall[] }>;

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function isBall(value: unknown, index: number): value is RestingBall {
  if (typeof value !== "object" || value === null) return false;
  const { at, r, rot, seed, cap, on, angle, rest } = value as RestingBall;
  return (
    [at, r, rot, seed, cap, on, angle, rest].every(isNumber) &&
    at >= 0 &&
    at <= 1 &&
    r >= 4 &&
    r <= 40 &&
    cap >= 0 &&
    cap <= 1 &&
    Number.isInteger(on) &&
    on >= -1 &&
    on < index
  );
}

function read(now: number): Kept {
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "{}",
    );
    if (typeof stored !== "object" || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored as Kept).filter(
        ([, page]) =>
          isNumber(page?.savedAt) &&
          now - page.savedAt < KEEP_MS &&
          Array.isArray(page.balls) &&
          page.balls.length <= MOST_BALLS &&
          page.balls.every(isBall),
      ),
    );
  } catch {
    // Storage is blocked, or holds something else: start afresh.
    return {};
  }
}

/** Keeps what stands on a page's ledge; an empty ledge is forgotten. */
export function keepScene(
  page: string,
  balls: RestingBall[],
  now = Date.now(),
) {
  const kept = Object.entries(read(now))
    .filter(([other]) => other !== page)
    .sort(([, a], [, b]) => b.savedAt - a.savedAt)
    .slice(0, MOST_PAGES - 1);
  // Balls come before what stands on them, so cutting the end is safe.
  if (balls.length > 0) {
    kept.push([page, { savedAt: now, balls: balls.slice(0, MOST_BALLS) }]);
  }
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries(kept)),
    );
  } catch {
    // Blocked or full: it just won't be there next time.
  }
}

/** What was left on a page's ledge, and how many seconds ago. */
export function keptScene(page: string, now = Date.now()) {
  const kept = read(now);
  if (!Object.hasOwn(kept, page)) return null;
  const { savedAt, balls } = kept[page];
  return { balls, secondsAway: Math.max(0, (now - savedAt) / 1000) };
}
