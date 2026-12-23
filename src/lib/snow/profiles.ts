/** Height of the snow at a point along a bank, in px. */
export type Profile = (x: number) => number;

/** A box of text, in px from the ledge's left end and up from its top. */
export interface TextBox {
  left: number;
  right: number;
  /** How far the bottom of the text is above the ledge. */
  gap: number;
}

/** Half the text column (`.wrapper` without its padding), plus some air. */
const COLUMN_HALF = 320 + 6;
/** How much steeper drifts may get per px across, so they don't slump. */
const DRIFT_SLOPE = 0.65;

const TALLEST_DRIFT = 60;
const TALLEST_DUNE = 170;
/** Deepest snow in front of the text column at the foot of the window. */
const COLUMN_DEPTH = 20;

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

/** The lower of two heights, rounded off where they meet, as snow would be. */
const softMin = (a: number, b: number) => {
  const soft = 9;
  const t = clamp(0.5 + (b - a) / (2 * soft), 0, 1);
  return b + (a - b) * t - soft * t * (1 - t);
};

/** How high the snow on the ledge can get: it fills the space, not the text. */
export function drift(width: number, texts: TextBox[], phase: number): Profile {
  const tallest = Math.min(TALLEST_DRIFT, width * 0.1);
  return (x) => {
    const wave =
      Math.sin(x / 82 + phase) * 0.17 + Math.sin(x / 41 + phase * 3) * 0.05;
    let height = tallest * (0.8 + wave);
    for (const { left, right, gap } of texts) {
      const beside = Math.max(0, left - x, x - right) - 8;
      height = softMin(
        height,
        Math.max(0, gap - 3) + Math.max(0, beside) * DRIFT_SLOPE,
      );
    }
    const end = Math.min(x, width - x);
    return Math.max(0, softMin(height, 3 + end * 0.9));
  };
}

/** How high the ground can get: dunes beside the text, shallow in front of it. */
export function dunes(width: number, height: number, phase: number): Profile {
  const tallest = Math.min(TALLEST_DUNE, height * 0.17);
  const small = width < 640 ? 0.8 : 1;
  return (x) => {
    const beside = Math.max(0, Math.abs(x - width / 2) - COLUMN_HALF);
    const column = COLUMN_DEPTH * small + Math.sin(x / 70 + phase) * 3;
    const roll = 0.85 + 0.15 * Math.sin(x / 62 + phase * 2);
    // Rises gently out of the column, then levels off.
    const dune = (tallest - column) * (1 - Math.exp(-((beside / 130) ** 1.6)));
    return softMin(column + dune * roll, column + beside * DRIFT_SLOPE + 9);
  };
}
