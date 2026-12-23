import { describe, expect, it } from "vitest";
import { bareFor, breaking, handedOver } from "./merge";

describe("handedOver", () => {
  it("gives up everything where the ledge goes down into the ground", () => {
    expect(handedOver(12, 6, 8, 10, true)).toBe(10);
  });

  it("keeps the snow while the ledge is clear of the ground", () => {
    expect(handedOver(30, 20, 8, 10, true)).toBe(0);
  });

  it("keeps the snow on the way up", () => {
    expect(handedOver(2, 6, 8, 10, true)).toBe(0);
  });

  it("leaves only what sticks out behind, if it never got clear", () => {
    expect(handedOver(4, 2, 8, 10, false)).toBe(6);
    expect(handedOver(-20, -22, 8, 10, false)).toBe(0);
  });

  it("leaves a ledge that never moved alone", () => {
    expect(handedOver(4, 4, 8, 10, false)).toBe(0);
  });
});

describe("breaking", () => {
  it("breaks more of a stack the harder it is hit", () => {
    const broken = [0.2, 0.6, 0.8, 1].map((force) => breaking(force, 3));
    expect(broken).toEqual([0, 1, 2, 3]);
  });

  it("never breaks more balls than there are", () => {
    expect(breaking(0.8, 1)).toBe(1);
  });
});

describe("bareFor", () => {
  it("differs along the ledge, so snow comes back in patches", () => {
    const waits = Array.from({ length: 100 }, (_, i) => bareFor(i * 4, 1));
    expect(Math.max(...waits) - Math.min(...waits)).toBeGreaterThan(5);
    expect(Math.min(...waits)).toBeGreaterThan(3);
    expect(Math.max(...waits)).toBeLessThan(15);
  });
});
