/** Width of one column of snow, in px. */
export const CELL = 3;
/** Snow steeper than this (px up per px across) slides down. */
const MAX_SLOPE = 1.1;

/**
 * A bank of snow as a row of column heights. It can be swept away, heaped up,
 * and it slowly snows back to its resting shape.
 */
export class SnowBank {
  readonly heights: Float32Array;
  private readonly rest: Float32Array;

  constructor(
    readonly width: number,
    restingHeight: (x: number) => number,
    /** Share of the resting height that is there from the start. */
    initial = 1,
  ) {
    const count = Math.max(2, Math.ceil(width / CELL) + 1);
    this.rest = Float32Array.from({ length: count }, (_, i) =>
      Math.max(0, restingHeight(Math.min(i * CELL, width))),
    );
    this.heights = this.rest.map((height) => height * initial);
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

  /** Heaps `area` px² of snow into a mound around `x`. */
  heap(x: number, area: number) {
    const half = Math.max(12, Math.sqrt(area) * 1.1);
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

  /** Lets steep edges slump and moves every column towards its resting height. */
  step(dt: number, regrowSeconds: number) {
    const { heights, rest } = this;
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
      if (heights[i] < rest[i]) {
        heights[i] = Math.min(
          rest[i],
          heights[i] + (rest[i] / regrowSeconds) * dt,
        );
      } else {
        // Mounds melt back slowly, so the bank never grows for good.
        heights[i] += (rest[i] - heights[i]) * Math.min(1, dt / 30);
      }
    }
  }
}
