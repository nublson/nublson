/** Width of one column of snow, in px. */
export const CELL = 3;
/** Snow steeper than this (px up per px across) slides down. */
const MAX_SLOPE = 1.1;

/**
 * A bank of snow as a row of column heights. It can be swept away, heaped up,
 * it snows back to its resting shape, and that shape itself keeps growing for
 * as long as it snows, until the bank is full.
 */
export class SnowBank {
  readonly heights: Float32Array;
  private readonly base: Float32Array;
  private readonly full: Float32Array;
  /** 0 to 1 per column: how far it has grown from `base` to `full`. */
  private readonly grown: Float32Array;
  /** Seconds per column before snow settles there again. */
  private readonly bare: Float32Array;

  constructor(
    readonly width: number,
    restingHeight: (x: number) => number,
    /** Share of the resting height that is there from the start. */
    initial = 1,
    /** How high it gets if it is left alone; defaults to not growing. */
    fullHeight = restingHeight,
    /** How far it has grown already, from 0 to 1. */
    grown = 0,
  ) {
    const count = Math.max(2, Math.ceil(width / CELL) + 1);
    const sample = (height: (x: number) => number) =>
      Float32Array.from({ length: count }, (_, i) =>
        Math.max(0, height(Math.min(i * CELL, width))),
      );
    this.base = sample(restingHeight);
    this.full = sample(fullHeight);
    this.grown = new Float32Array(count).fill(grown);
    this.bare = new Float32Array(count);
    this.heights = this.base.map((_, i) => this.restAt(i) * initial);
  }

  private restAt(i: number): number {
    return this.base[i] + (this.full[i] - this.base[i]) * this.grown[i];
  }

  /** Whether the snow between two points has no room left to grow. */
  isFull(from: number, to: number): boolean {
    const start = Math.max(0, Math.ceil(from / CELL));
    const end = Math.min(this.heights.length - 1, Math.floor(to / CELL));
    let height = 0;
    let room = 0;
    for (let i = start; i <= end; i++) {
      height += this.heights[i];
      room += this.full[i];
    }
    return height >= room * 0.9;
  }

  heightAt(x: number): number {
    if (x < 0 || x > this.width) return 0;
    const at = x / CELL;
    const i = Math.floor(at);
    const left = this.heights[i];
    const right = this.heights[i + 1] ?? left;
    return left + (right - left) * (at - i);
  }

  /** Clears the snow between two points and returns how much came off (px²). */
  sweep(from: number, to: number, share = 1): number {
    const start = Math.max(0, Math.ceil(Math.min(from, to) / CELL));
    const end = Math.min(
      this.heights.length - 1,
      Math.floor(Math.max(from, to) / CELL),
    );
    let removed = 0;
    for (let i = start; i <= end; i++) {
      const taken = this.heights[i] * share;
      this.heights[i] -= taken;
      removed += taken * CELL;
    }
    return removed;
  }

  /** Heaps `area` px² of snow into a mound reaching `half` px around `x`. */
  heap(x: number, area: number, half = Math.max(12, Math.sqrt(area) * 1.1)) {
    const start = Math.max(0, Math.ceil((x - half) / CELL));
    const end = Math.min(
      this.heights.length - 1,
      Math.floor((x + half) / CELL),
    );
    for (let i = start; i <= end; i++) {
      const t = (i * CELL - x) / half;
      // Raised cosine: its mean over the mound is half its peak.
      this.heights[i] += (area / half) * 0.5 * (1 + Math.cos(Math.PI * t));
    }
  }

  /**
   * Snow that lands here to stay: the bank is that much closer to full. Where
   * it already is full, there is no room and the snow is lost.
   */
  settle(x: number, area: number) {
    const half = 36;
    const start = Math.max(0, Math.ceil((x - half) / CELL));
    const end = Math.min(
      this.heights.length - 1,
      Math.floor((x + half) / CELL),
    );
    for (let i = start; i <= end; i++) {
      const room = this.full[i] - this.base[i];
      if (room <= 0) continue;
      const t = (i * CELL - x) / half;
      const layer = (area / (2 * half)) * (1 + Math.cos(Math.PI * t));
      this.grown[i] = Math.min(1, this.grown[i] + layer / room);
      this.heights[i] = Math.max(
        this.heights[i],
        Math.min(this.full[i], this.heights[i] + layer),
      );
    }
  }

  /** Takes snow off a column for good: it starts all over from nothing. */
  take(column: number, amount: number) {
    this.heights[column] = Math.max(0, this.heights[column] - amount);
    this.grown[column] = 0;
  }

  /** Adds snow to a column, which keeps as much of it as it has room for. */
  give(column: number, amount: number) {
    const room = this.full[column] - this.base[column];
    this.heights[column] += amount;
    if (room <= 0) return;
    this.grown[column] = Math.min(1, this.grown[column] + amount / room);
  }

  /** Lets no snow settle on a column for a while. */
  keepBare(column: number, seconds: number) {
    this.bare[column] = seconds;
  }

  /** Presses a hollow into the snow and pushes what was there up around it. */
  dent(x: number, half: number, share: number) {
    let moved = 0;
    const start = Math.max(0, Math.ceil((x - half) / CELL));
    const end = Math.min(this.heights.length - 1, Math.floor((x + half) / CELL));
    for (let i = start; i <= end; i++) {
      const t = (i * CELL - x) / half;
      const taken = this.heights[i] * share * (1 - t * t);
      this.heights[i] -= taken;
      moved += taken * CELL;
    }
    this.heap(x - half * 1.5, moved / 2, half * 0.8);
    this.heap(x + half * 1.5, moved / 2, half * 0.8);
  }

  /** Eases snow deeper than `level` down to it; returns how much went (px²). */
  carve(from: number, to: number, level: number, share = 1): number {
    const start = Math.max(0, Math.ceil(Math.min(from, to) / CELL));
    const end = Math.min(
      this.heights.length - 1,
      Math.floor(Math.max(from, to) / CELL),
    );
    let removed = 0;
    for (let i = start; i <= end; i++) {
      const taken = Math.max(0, this.heights[i] - level) * share;
      this.heights[i] -= taken;
      removed += taken * CELL;
    }
    return removed;
  }

  /** Lets steep edges slump and moves every column towards its resting height. */
  step(dt: number, regrowSeconds: number, growSeconds = Infinity) {
    const { heights, base, full, grown, bare } = this;
    const maxStep = MAX_SLOPE * CELL;
    for (let i = 0; i < heights.length - 1; i++) {
      const excess = Math.abs(heights[i] - heights[i + 1]) - maxStep;
      if (excess <= 0) continue;
      const slide = excess * Math.min(0.5, dt * 14);
      const down = heights[i] > heights[i + 1] ? 1 : -1;
      heights[i] -= slide * down;
      heights[i + 1] += slide * down;
    }
    for (let i = 0; i < heights.length; i++) {
      if (bare[i] > 0) {
        bare[i] -= dt;
        continue;
      }
      grown[i] = Math.min(1, grown[i] + dt / growSeconds);
      const rest = this.restAt(i);
      if (heights[i] < rest) {
        // A deep drift takes longer to come back than a dusting.
        const deep = Math.max(0, full[i] - base[i]);
        const rate = base[i] / regrowSeconds + deep / (regrowSeconds * 3);
        heights[i] = Math.min(rest, heights[i] + rate * dt);
      } else {
        // Mounds settle back slowly into the snow around them.
        heights[i] += (rest - heights[i]) * Math.min(1, dt / 30);
      }
    }
  }
}
