/** A beat to see the hit before anything gives way. */
const CRACK_SECONDS = 0.05;
/** Each piece goes a moment after the one below it. */
const STAGGER_SECONDS = 0.035;
/** For a ball of this radius; bigger ones have further to fall. */
const FALL_SECONDS = 0.2;
const USUAL_RADIUS = 16;

/** A snowball that is falling apart, measured like balls on the ledge. */
export interface Piece {
  x: number;
  y: number;
  r: number;
  rot: number;
  seed: number;
}

export interface PieceShape {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  /** 0 to 1: how far the cracks have opened. */
  cracked: number;
}

const unit = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Snowballs cracking, dropping and flattening into the heap they leave. */
export class Slump {
  private age = 0;
  private released = 0;
  private readonly seconds: number;
  private readonly fallSeconds: number;

  constructor(
    /** Lowest first. */
    readonly pieces: Piece[],
    /** Snow left in the heap, in px². */
    private readonly area: number,
  ) {
    const biggest = Math.max(...pieces.map(({ r }) => r));
    this.fallSeconds = FALL_SECONDS * Math.sqrt(biggest / USUAL_RADIUS);
    this.seconds =
      CRACK_SECONDS + STAGGER_SECONDS * (pieces.length - 1) + this.fallSeconds;
  }

  get done(): boolean {
    return this.age >= this.seconds;
  }

  get x(): number {
    return this.pieces[0].x;
  }

  /** Half the width of the finished heap. */
  get spread(): number {
    return Math.max(14, Math.sqrt(this.area) * 1.1);
  }

  /** Moves on and returns how much snow (px²) reached the heap meanwhile. */
  step(dt: number): number {
    this.age += dt;
    const fallen = unit(
      (this.age - CRACK_SECONDS) / (this.seconds - CRACK_SECONDS),
    );
    const total = this.area * smooth(fallen);
    const arrived = total - this.released;
    this.released = total;
    return arrived;
  }

  shapeOf(index: number): PieceShape {
    const { x, y, r } = this.pieces[index];
    const start = CRACK_SECONDS + index * STAGGER_SECONDS;
    const t = unit((this.age - start) / this.fallSeconds);
    // Falls like a weight, and only spreads once it is on its way down.
    const drop = t * t;
    const flat = smooth(unit((t - 0.35) / 0.65));
    const scaleY = 1 - 0.9 * flat;
    const outward = index % 2 === 0 ? -1 : 1;
    return {
      x: x + outward * r * 0.35 * drop,
      y: (y + r) * (1 - drop) - r * scaleY,
      scaleX: 1 + 0.6 * flat,
      scaleY,
      cracked: unit(this.age / CRACK_SECONDS),
    };
  }
}
