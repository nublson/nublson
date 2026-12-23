/** Pull back to rest, drag, and how strongly neighbouring snow is dragged along. */
const STIFFNESS = 260;
const DRAG = 21;
const COHESION = 420;
const FURTHEST = 14;

/**
 * How a bank gives when something runs into it: every column is pushed out of
 * place, drags its neighbours along and settles back within half a second.
 */
export class Jolt {
  /** Px above (or, negative, below) where each column rests. */
  readonly offsets: Float32Array;
  private readonly speeds: Float32Array;
  private readonly targets: Float32Array;
  active = false;

  constructor(columns: number) {
    this.offsets = new Float32Array(columns);
    this.speeds = new Float32Array(columns);
    this.targets = new Float32Array(columns);
  }

  /** Hits one column at `speed` px/s; positive is up. */
  kick(column: number, speed: number) {
    if (column < 0 || column >= this.speeds.length) return;
    this.speeds[column] += speed;
    this.active = true;
  }

  /** Holds a column out of place until the next step. */
  hold(column: number, offset: number) {
    if (column < 0 || column >= this.targets.length) return;
    this.targets[column] = offset;
    this.active = true;
  }

  /** Moves a column out of place at once; it eases back from there. */
  shift(column: number, offset: number) {
    if (column < 0 || column >= this.offsets.length) return;
    this.offsets[column] += offset;
    this.active = true;
  }

  step(dt: number) {
    if (!this.active) return;
    const { offsets, speeds, targets } = this;
    const last = offsets.length - 1;
    const half = Math.min(dt, 1 / 30) / 2;
    let moving = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i <= last; i++) {
        const left = offsets[Math.max(0, i - 1)];
        const right = offsets[Math.min(last, i + 1)];
        const pull =
          STIFFNESS * (targets[i] - offsets[i]) +
          COHESION * (left + right - 2 * offsets[i]) -
          DRAG * speeds[i];
        speeds[i] += pull * half;
      }
      for (let i = 0; i <= last; i++) {
        const next = offsets[i] + speeds[i] * half;
        offsets[i] = Math.max(-FURTHEST, Math.min(FURTHEST, next));
        moving = Math.max(moving, Math.abs(offsets[i]), Math.abs(speeds[i]) / 20);
      }
    }
    targets.fill(0);
    if (moving > 0.05) return;
    offsets.fill(0);
    speeds.fill(0);
    this.active = false;
  }
}

/**
 * Whether a ledge runs into the ground's snow between two frames. `before` and
 * `after` are its heights above the floor. Going down (-1) its underside lands
 * on the snow; coming up (1) the snow it carries breaks through from below.
 */
export function meeting(
  before: number,
  after: number,
  ground: number,
  carried: number,
): -1 | 0 | 1 {
  if (ground < 1) return 0;
  if (before > ground && after <= ground) return -1;
  if (before + carried < ground && after + carried >= ground) return 1;
  return 0;
}
