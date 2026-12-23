import { clamp, random, type Wake, type World } from "./world";

/** Snow that slid off a full ledge, on its way down to the ground. */
export interface Spill {
  x: number;
  y: number;
  speed: number;
  /** Sideways, away from the section, so it lands clear of the text. */
  drift: number;
  phase: number;
  r: number;
}

/**
 * Once an end of the ledge is full, what keeps falling on it slides off in
 * small slips, drifts down beside the section and builds up the ground.
 */
export function createSpills(world: World, wake: Wake) {
  const { ledge } = world;
  let spills: Spill[] = [];
  let nextSpill = 0;

  const spillFrom = (onLeft: boolean) => {
    if (!ledge.bank) return;
    const out = onLeft ? -1 : 1;
    const edge = onLeft ? 0 : ledge.bank.width;
    ledge.bank.carve(edge, edge - out * random(18, 34), 3, 0.45);
    wake(500);
    for (let i = 0; i < 9; i++) {
      spills.push({
        // Clear of the section, but still on the screen of a phone.
        x: clamp(ledge.x + edge + out * random(3, 13), 2, world.width - 2),
        y: ledge.y - random(-14, 8),
        speed: random(45, 85),
        drift: out * random(4, 18),
        phase: random(0, 6),
        r: random(0.9, 2.3),
      });
    }
  };

  const step = (elapsed: number) => {
    if (ledge.bank && ledge.y > 0 && ledge.y < world.height) {
      nextSpill -= elapsed;
      if (nextSpill <= 0) {
        nextSpill = random(1.6, 4);
        const onLeft = Math.random() < 0.5;
        const from = onLeft ? 0 : ledge.bank.width - 60;
        if (ledge.bank.isFull(from, from + 60)) spillFrom(onLeft);
      }
    }
    spills = spills.filter((spill) => {
      spill.phase += elapsed * 2;
      const sideways = spill.drift + Math.cos(spill.phase) * 5;
      spill.x = clamp(spill.x + sideways * elapsed, 2, world.width - 2);
      spill.y += spill.speed * elapsed;
      if (spill.y < world.height - world.ground.heightAt(spill.x)) return true;
      world.ground.settle(spill.x, spill.r * spill.r * 9);
      return false;
    });
  };

  return {
    get all() {
      return spills;
    },
    clear: () => {
      spills = [];
    },
    step,
  };
}
