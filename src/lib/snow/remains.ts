import {
  clamp,
  GRAVITY,
  isBuried,
  random,
  shelfOf,
  type Place,
  type Wake,
  type World,
} from "./world";

export const PARTS = ["arm", "carrot", "eye", "scarf"] as const;
export type Part = (typeof PARTS)[number];

/** Half its length and half its thickness, as shares of the ball it was on. */
const SHAPES: Record<Part, { long: number; thick: number }> = {
  arm: { long: 0.5, thick: 0.24 },
  carrot: { long: 0.36, thick: 0.13 },
  eye: { long: 0.13, thick: 0.13 },
  scarf: { long: 0.8, thick: 0.2 },
};

/** About six snowmen; past that, the oldest pieces sink into the snow. */
export const MOST_REMAINS = 40;
const SINK_SECONDS = 1;
/** A piece rides on the snow this long after landing, while a heap grows. */
const FRESH_SECONDS = 1;
/** How fast (px/s) new snow covers what lies on the ledge: in a minute or two. */
const COVERED_BY = 0.06;
/** With less snow than this (px) on the ledge, nothing on it is covered. */
const THIN = 2;
/** Within reach of a mouse, and of a finger on the ledge and on the ground. */
const MOUSE_REACH = 8;
const LEDGE_REACH = 22;
const GROUND_REACH = 12;

/** Something a snowman wore. Placed like a ball: see `Ball`. */
export interface Remain {
  part: Part;
  mode: "resting" | "air" | "held";
  place: Place;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Radius of the ball it was on, which everything is drawn from. */
  size: number;
  /** How far it reaches from its middle. */
  r: number;
  rot: number;
  spin: number;
  /** The angle it settles at. */
  lie: number;
  /** How high above the ledge, or the floor, it lies in the snow. */
  depth: number;
  /** How much snow has fallen on it, and how high the snow was last. */
  cover: number;
  surface: number;
  /** Seconds since it landed. */
  age: number;
  /** 0 to 1: how far it has sunk away, to make room for newer pieces. */
  sunk: number;
}

/** A piece at rest, in a form that fits any screen and can be stored. */
export interface KeptRemain {
  part: Part;
  place: Place;
  at: number;
  size: number;
  rot: number;
  cover: number;
}

interface Round {
  x: number;
  y: number;
  r: number;
}

const makeRemain = (
  piece: Pick<Remain, "part" | "size" | "x" | "y"> & Partial<Remain>,
): Remain => ({
  mode: "air",
  place: "ledge",
  vx: 0,
  vy: 0,
  r: Math.max(1.6, SHAPES[piece.part].long * piece.size),
  rot: 0,
  spin: 0,
  lie: 0,
  depth: 0,
  cover: 0,
  surface: 0,
  age: 0,
  sunk: 0,
  ...piece,
});

const thickness = ({ part, size }: Remain) =>
  Math.max(1.6, SHAPES[part].thick * size);

export type Remains = ReturnType<typeof createRemains>;

/** What snowmen leave behind: arms, eyes, carrots and scarves. */
export function createRemains(world: World, wake: Wake) {
  const { ledge } = world;
  let pieces: Remain[] = [];

  const onScreen = (piece: Remain) => {
    if (piece.mode !== "resting") return { x: piece.x, y: piece.y };
    const shelf = shelfOf(world, piece.place);
    return { x: piece.x + shelf.x, y: piece.y + shelf.y };
  };

  const surfaceAt = (place: Place, x: number) =>
    shelfOf(world, place).bank?.heightAt(x) ?? 0;

  const isCovered = (piece: Remain) =>
    piece.mode === "resting" &&
    piece.place === "ledge" &&
    piece.cover > thickness(piece) * 2;

  const makeRoom = () => {
    const staying = pieces.filter((piece) => piece.sunk === 0);
    for (const piece of staying.slice(0, -MOST_REMAINS)) piece.sunk = 0.01;
  };

  /** A snowman comes apart: everything it wore flies off, harder with force. */
  const scatter = (head: Round, body: Round, force: number) => {
    const fling = (part: Part, on: Round, dx: number, dy: number) => {
      const way = Math.sign(dx) || (Math.random() < 0.5 ? -1 : 1);
      pieces.push(
        makeRemain({
          part,
          size: on.r,
          x: on.x + dx * on.r,
          y: on.y + dy * on.r,
          vx: way * random(45, 165) * (0.5 + 1.5 * force),
          vy: -random(190, 340) * (0.7 + 0.7 * force),
          rot: part === "arm" ? way * -0.5 : 0,
          spin: way * random(3, 10),
        }),
      );
    };
    fling("scarf", head, 0, 0.8);
    fling("carrot", head, -0.4, 0.1);
    for (const side of [-1, 1]) {
      fling("eye", head, side * 0.34, -0.22);
      fling("arm", body, side * 0.95, -0.3);
    }
    makeRoom();
    wake();
  };

  const land = (piece: Remain, place: Place) => {
    const shelf = shelfOf(world, place);
    piece.mode = "resting";
    piece.place = place;
    piece.x -= shelf.x;
    piece.y -= shelf.y;
    piece.depth = surfaceAt(place, piece.x);
    piece.cover = 0;
    piece.surface = piece.depth;
    piece.age = 0;
    // A scarf has a right side up; the rest can lie either way round.
    const turn = piece.part === "scarf" ? Math.PI * 2 : Math.PI;
    piece.lie = Math.round(piece.rot / turn) * turn + random(-0.25, 0.25);
    piece.vx = 0;
    piece.vy = 0;
    piece.spin = 0;
    wake();
  };

  const toAir = (piece: Remain) => {
    const { x, y } = onScreen(piece);
    piece.x = x;
    piece.y = y;
    piece.mode = "air";
  };

  const stepAir = (piece: Remain, dt: number) => {
    const previousY = piece.y;
    piece.vy = Math.min(1200, piece.vy + GRAVITY * dt);
    piece.vx *= Math.exp(-dt * 1.2);
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    piece.rot += piece.spin * dt;
    // Off the side of the screen it would be lost: it comes back instead.
    const edge = Math.min(piece.r + 2, world.width / 2);
    if (piece.x < edge || piece.x > world.width - edge) {
      piece.x = clamp(piece.x, edge, world.width - edge);
      piece.vx *= -0.4;
    }
    if (piece.vy <= 0) return;
    const x = piece.x - ledge.x;
    if (
      ledge.bank &&
      x > 0 &&
      x < ledge.bank.width &&
      !isBuried(world, piece.x) &&
      previousY <= ledge.y &&
      piece.y >= ledge.y - ledge.bank.heightAt(x)
    ) {
      land(piece, "ledge");
    } else if (piece.y >= world.height - world.ground.heightAt(piece.x)) {
      land(piece, "ground");
    }
  };

  const stepResting = (piece: Remain, dt: number, elapsed: number) => {
    const { bank } = shelfOf(world, piece.place);
    if (!bank) return;
    piece.age += elapsed;
    if (piece.place === "ledge" && (piece.x < 0 || piece.x > bank.width)) {
      const way = Math.sign(piece.x);
      toAir(piece);
      piece.vx = way * 50;
      piece.spin = way * 5;
      return;
    }
    piece.x = clamp(piece.x, 0, bank.width);
    const surface = bank.heightAt(piece.x);
    if (piece.place === "ground") {
      // Always on top: down here nothing gets lost.
      piece.depth += (surface - piece.depth) * (1 - Math.exp(-dt * 20));
    } else {
      // Snow that is swept off comes off the piece first.
      const swept = Math.max(0, piece.surface - surface);
      const settled = piece.age > FRESH_SECONDS && !isCovered(piece);
      const fallen = settled ? COVERED_BY * elapsed : 0;
      const cover = Math.max(0, piece.cover + fallen - swept);
      piece.cover = surface < THIN ? 0 : cover;
      piece.surface = surface;
      // On thin snow that is below the ledge's edge, where it isn't painted.
      piece.depth = surface - piece.cover;
    }
    piece.rot += (piece.lie - piece.rot) * (1 - Math.exp(-dt * 16));
    const y = -piece.depth - thickness(piece) * (0.8 - 4 * piece.sunk);
    // Lands from wherever it was, rather than jumping there.
    piece.y += (y - piece.y) * (1 - Math.exp(-dt * 30));
  };

  const step = (dt: number, elapsed: number) => {
    for (const piece of pieces) {
      if (piece.mode === "air") stepAir(piece, dt);
      else if (piece.mode === "resting") stepResting(piece, dt, elapsed);
      if (piece.sunk > 0) piece.sunk += elapsed / SINK_SECONDS;
    }
    pieces = pieces.filter((piece) => piece.sunk < 1 || piece.mode === "held");
  };

  /** The ledge has gone down into the ground, and leaves these behind there. */
  const toGround = (force: number) => {
    for (const piece of pieces) {
      if (piece.mode !== "resting" || piece.place !== "ledge") continue;
      if (!isBuried(world, piece.x + ledge.x)) continue;
      const lifted = world.height - ledge.y;
      piece.x += ledge.x;
      piece.y -= lifted;
      piece.depth += lifted;
      piece.place = "ground";
      piece.age = 0;
      if (force < 0.4) continue;
      toAir(piece);
      piece.y = Math.min(
        piece.y,
        world.height - world.ground.heightAt(piece.x) - 1,
      );
      piece.vx = random(-60, 60) * force;
      piece.vy = -random(120, 300) * force;
      piece.spin = random(-7, 7);
    }
  };

  /** Pushed along by the pointer rolling snow past it. */
  const nudge = (from: number, to: number) => {
    const way = Math.sign(to - from);
    for (const piece of pieces) {
      if (piece.mode !== "resting" || piece.place !== "ledge") continue;
      if (isCovered(piece)) continue;
      const reach = 4 + piece.r * 0.6;
      if (piece.x <= Math.min(from, to) - reach) continue;
      if (piece.x >= Math.max(from, to) + reach) continue;
      piece.x = to + way * reach;
      piece.surface = surfaceAt("ledge", piece.x);
      piece.age = 0;
    }
  };

  /** The nearest piece in reach that isn't under the snow. */
  const pieceAt = (x: number, y: number, touch: boolean) => {
    let nearest: Remain | undefined;
    let least = Infinity;
    for (const piece of pieces) {
      if (piece.sunk > 0 || isCovered(piece)) continue;
      const onLedge = piece.mode === "resting" && piece.place === "ledge";
      // Below the ledge, a touch is meant for the page.
      if (touch && onLedge && y > ledge.y + 4) continue;
      const reach = !touch
        ? MOUSE_REACH
        : onLedge
          ? LEDGE_REACH
          : GROUND_REACH;
      const at = onScreen(piece);
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance > Math.max(piece.r, reach) || distance >= least) {
        continue;
      }
      nearest = piece;
      least = distance;
    }
    return nearest;
  };

  const pickUp = (piece: Remain) => {
    toAir(piece);
    piece.mode = "held";
    piece.vx = 0;
    piece.vy = 0;
  };

  const kept = (): KeptRemain[] =>
    pieces
      .filter((piece) => piece.mode === "resting" && piece.sunk === 0)
      .map(({ part, place, x, size, rot, cover }) => ({
        part,
        place,
        at: clamp(x / (place === "ledge" ? ledge.width : world.width), 0, 1),
        size,
        rot,
        cover,
      }));

  const setOut = (resting: KeptRemain[]) => {
    for (const { part, place, at, size, rot, cover } of resting) {
      const x = at * (place === "ledge" ? ledge.width : world.width);
      const surface = surfaceAt(place, x);
      const depth = surface - cover;
      pieces.push(
        makeRemain({
          part,
          place,
          size,
          x,
          y: -depth,
          rot,
          lie: rot,
          depth,
          cover,
          surface,
          mode: "resting",
          age: FRESH_SECONDS,
        }),
      );
    }
    makeRoom();
    wake();
  };

  return {
    get all(): readonly Remain[] {
      return pieces;
    },
    /** Some are in the air, or in the hand. */
    get flying() {
      return pieces.some((piece) => piece.mode !== "resting");
    },
    get onGround() {
      return pieces.some(
        (piece) => piece.mode === "resting" && piece.place === "ground",
      );
    },
    get moving() {
      return pieces.some(
        (piece) =>
          piece.mode !== "resting" ||
          piece.age < FRESH_SECONDS ||
          piece.sunk > 0,
      );
    },
    /** Takes away what lies there, for a ledge that is gone or laid out anew. */
    clear: () => {
      pieces = pieces.filter((piece) => piece.mode !== "resting");
    },
    isCovered,
    kept,
    nudge,
    onScreen,
    pickUp,
    pieceAt,
    scatter,
    setOut,
    step,
    toGround,
  };
}
