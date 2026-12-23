import { overLedge, random, type World } from "./world";

export interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
}

export type Powder = ReturnType<typeof createPowder>;

/** Loose snow in the air, thrown up by whatever hits the snow. */
export function createPowder(world: World) {
  const { ledge } = world;
  let grains: Grain[] = [];
  /** Powder too fine to see as grains; `r` grows and `life` runs from 1. */
  let mist: Grain[] = [];

  const puff = (x: number, y: number, count: number, vx = 0, power = 1) => {
    for (let i = 0; i < count && grains.length < 160; i++) {
      grains.push({
        x: x + random(-6, 6),
        y: y + random(-5, 0),
        vx: vx * random(0.1, 0.45) + random(-55, 55) * power,
        vy: random(-190, -40) * power,
        r: random(0.8, 2.6),
        life: random(0.4, 0.9),
      });
    }
  };

  /** Fine grains, and now and then a soft puff that hangs behind them. */
  const spray = (x: number, y: number, force: number) => {
    const outwards = ((x - world.width / 2) / world.width) * 260 * force;
    if (mist.length < 44 && Math.random() < 0.7) {
      mist.push({
        x,
        y: y - random(0, 6),
        vx: outwards * 0.4 + random(-20, 20),
        vy: -random(20, 40 + 70 * force),
        r: random(7, 12 + 10 * force),
        life: 1,
      });
    }
    for (let i = 0; i < 1 + 2 * force && grains.length < 260; i++) {
      // Mostly low and slow, with a few thrown high.
      const kick = Math.random() ** 2;
      grains.push({
        x: x + random(-4, 4),
        y: y - random(0, 4),
        vx: outwards + random(-60, 60) * (0.5 + kick),
        vy: -(50 + kick * 330) * (0.4 + 0.6 * force) - random(0, 40),
        r: random(0.45, 1.5),
        life: random(0.4, 0.95),
      });
    }
  };

  const step = (dt: number) => {
    mist = mist.filter((puff) => {
      puff.life -= dt * 1.3;
      // The air stops it almost at once, and then it only spreads.
      const slower = Math.exp(-dt * 3);
      puff.vx *= slower;
      puff.vy *= slower;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.r += dt * 16;
      return puff.life > 0;
    });
    grains = grains.filter((grain) => {
      grain.life -= dt;
      grain.vy += 700 * dt;
      const wasAbove = grain.y <= ledge.y;
      grain.x += grain.vx * dt;
      grain.y += grain.vy * dt;
      // Powder settles on the ledge instead of falling through it.
      if (wasAbove && grain.y > ledge.y && overLedge(world, grain.x)) return false;
      return grain.life > 0;
    });
  };

  return {
    get grains() {
      return grains;
    },
    get mist() {
      return mist;
    },
    get active() {
      return grains.length > 0 || mist.length > 0;
    },
    puff,
    spray,
    step,
  };
}
