import { describe, expect, it } from "vitest";
import { CELL, SnowBank } from "./bank";

const total = (bank: SnowBank) =>
  bank.heights.reduce((sum, height) => sum + height * CELL, 0);

describe("SnowBank", () => {
  it("sweeps snow away and reports how much came off", () => {
    const bank = new SnowBank(300, () => 10);
    const before = total(bank);
    const removed = bank.sweep(200, 100);
    expect(bank.heightAt(150)).toBe(0);
    expect(bank.heightAt(50)).toBe(10);
    expect(before - total(bank)).toBeCloseTo(removed);
  });

  it("ignores sweeps outside the bank", () => {
    const bank = new SnowBank(300, () => 10);
    expect(bank.sweep(-80, -20)).toBe(0);
    expect(bank.sweep(320, 400)).toBe(0);
    expect(bank.heightAt(-1)).toBe(0);
  });

  it("heaps roughly the area it was given", () => {
    const bank = new SnowBank(600, () => 0);
    bank.heap(300, 900);
    expect(total(bank)).toBeGreaterThan(850);
    expect(total(bank)).toBeLessThan(950);
    expect(bank.heightAt(300)).toBeGreaterThan(bank.heightAt(280));
  });

  it("snows back to its resting height and no further", () => {
    const bank = new SnowBank(300, () => 10);
    bank.sweep(0, 300);
    for (let i = 0; i < 60 * 5; i++) bank.step(1 / 60, 10);
    expect(bank.heightAt(150)).toBeCloseTo(5, 0);
    for (let i = 0; i < 60 * 10; i++) bank.step(1 / 60, 10);
    expect(bank.heightAt(150)).toBeCloseTo(10);
  });

  it("lets a steep edge slump", () => {
    const bank = new SnowBank(300, () => 30);
    bank.sweep(100, 200);
    for (let i = 0; i < 60; i++) bank.step(1 / 60, 1e6);
    expect(bank.heightAt(96)).toBeLessThan(30);
    expect(bank.heightAt(102)).toBeGreaterThan(0);
  });
});
