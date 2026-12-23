import { describe, expect, it } from "vitest";
import { drift, dunes } from "./profiles";

const along = (width: number) => Array.from({ length: width }, (_, x) => x);
const steepest = (at: (x: number) => number, width: number) =>
  Math.max(...along(width - 1).map((x) => Math.abs(at(x + 1) - at(x))));

describe("drift", () => {
  const texts = [
    { left: 0, right: 55, gap: 16 },
    { left: 620, right: 640, gap: 16 },
  ];

  it("fills the open space but never covers the text above", () => {
    const at = drift(640, texts, 1);
    for (const { left, right, gap } of texts) {
      for (let x = left; x <= right; x++) expect(at(x)).toBeLessThan(gap);
    }
    expect(at(320)).toBeGreaterThan(35);
  });

  it("is never so steep that it slumps by itself", () => {
    expect(steepest(drift(640, texts, 2), 640)).toBeLessThan(1.1);
  });
});

describe("dunes", () => {
  it("stays shallow in front of the text and piles up beside it", () => {
    const at = dunes(1440, 900, 1);
    for (let x = 384; x <= 1056; x++) expect(at(x)).toBeLessThan(24);
    expect(at(5)).toBeGreaterThan(90);
    expect(steepest(at, 1440)).toBeLessThan(1.1);
  });

  it("stays shallow all the way across a phone", () => {
    const at = dunes(393, 760, 1);
    expect(Math.max(...along(393).map(at))).toBeLessThan(24);
  });
});
