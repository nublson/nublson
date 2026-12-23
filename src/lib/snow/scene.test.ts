import { beforeEach, describe, expect, it } from "vitest";
import { keepScene, keptScene, starters, type RestingBall } from "./scene";

const ball = (over: Partial<RestingBall> = {}): RestingBall => ({
  at: 0.5,
  r: 14,
  rot: 1,
  seed: 7,
  cap: 0,
  on: -1,
  angle: 0,
  rest: 0,
  ...over,
});
const DAY = 24 * 60 * 60 * 1000;

describe("starters", () => {
  it.each([343, 640])("fit on a ledge %ipx wide, clear of its links", (width) => {
    const link = { left: width - 22, right: width, gap: 16 };
    const [big, small] = starters(width, [link]);
    expect(small.r).toBeLessThan(big.r);
    expect(small.at * width - big.at * width).toBeGreaterThan(big.r + small.r);
    expect(small.at * width + small.r).toBeLessThan(link.left);
  });

  it("leaves them out when text fills the space above", () => {
    expect(starters(343, [{ left: 0, right: 343, gap: 10 }])).toEqual([]);
  });
});

describe("kept scenes", () => {
  beforeEach(() => localStorage.clear());

  it("brings back a snowman on its own page only", () => {
    const snowman = [ball(), ball({ r: 10, on: 0, angle: 0.1 })];
    keepScene("/", snowman, [], 1000);
    expect(keptScene("/", 6000)).toEqual({
      balls: snowman,
      remains: [],
      secondsAway: 5,
    });
    expect(keptScene("/writings", 6000)).toBeNull();
  });

  it("keeps what broken snowmen left, and drops it if it is damaged", () => {
    const carrot = {
      part: "carrot",
      place: "ground",
      at: 0.3,
      size: 14,
      rot: 0,
      cover: 2,
    } as const;
    keepScene("/", [], [carrot], 0);
    expect(keptScene("/", 0)?.remains).toEqual([carrot]);
    keepScene("/", [], [{ ...carrot, size: 900 }], 0);
    expect(keptScene("/", 0)).toBeNull();
  });

  it("forgets an empty ledge, and last winter's", () => {
    keepScene("/", [ball()], [], 0);
    expect(keptScene("/", 46 * DAY)).toBeNull();
    keepScene("/", [], [], 1000);
    expect(keptScene("/", 1000)).toBeNull();
  });

  it("keeps only the latest few pages", () => {
    for (let i = 0; i < 8; i++) keepScene(`/${i}`, [ball()], [], i);
    expect(keptScene("/2", 10)).toBeNull();
    expect(keptScene("/3", 10)).not.toBeNull();
    expect(keptScene("/7", 10)).not.toBeNull();
  });

  it.each([
    ["not JSON", "{"],
    ["null", "null"],
    ["a ball standing on itself", JSON.stringify({ "/": { savedAt: 0, balls: [ball({ on: 0 })] } })],
    ["a giant", JSON.stringify({ "/": { savedAt: 0, balls: [ball({ r: 9000 })] } })],
    ["no balls", JSON.stringify({ "/": { savedAt: 0 } })],
  ])("ignores broken storage: %s", (_label, stored) => {
    localStorage.setItem("snow:kept", stored);
    expect(keptScene("/", 1)).toBeNull();
  });
});
