import { describe, expect, it } from "vitest";
import { Jolt, meeting } from "./jolt";

const run = (jolt: Jolt, seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) jolt.step(dt);
};

describe("Jolt", () => {
  it("gives way, takes its neighbours along and settles", () => {
    const jolt = new Jolt(41);
    for (let i = 18; i <= 22; i++) jolt.kick(i, -200);
    run(jolt, 0.05);
    expect(jolt.offsets[20]).toBeLessThan(-2);
    expect(jolt.offsets[16]).toBeLessThan(0);
    run(jolt, 1.5);
    expect(jolt.active).toBe(false);
    expect(jolt.offsets[20]).toBe(0);
  });

  it("stays in bounds however hard it is hit, even in slow frames", () => {
    const jolt = new Jolt(20);
    for (let i = 0; i < 20; i++) jolt.kick(i, i % 2 ? 9000 : -9000);
    run(jolt, 3, 1 / 20);
    expect(jolt.active).toBe(false);
  });

  it("bulges for as long as something is inside it", () => {
    const jolt = new Jolt(9);
    for (let n = 0; n < 60; n++) {
      for (let i = 0; i < 9; i++) jolt.hold(i, 6);
      jolt.step(1 / 60);
    }
    expect(jolt.offsets[4]).toBeCloseTo(6, 0);
    run(jolt, 1.5);
    expect(jolt.active).toBe(false);
  });
});

describe("meeting", () => {
  it("lands from above and breaks through from below, once each", () => {
    expect(meeting(30, 18, 20, 9)).toBe(-1);
    expect(meeting(18, 5, 20, 9)).toBe(0);
    expect(meeting(5, 14, 20, 9)).toBe(1);
    expect(meeting(14, 30, 20, 9)).toBe(0);
  });

  it("needs snow to run into", () => {
    expect(meeting(5, -5, 0, 9)).toBe(0);
  });
});
