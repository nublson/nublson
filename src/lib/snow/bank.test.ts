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

  it("keeps growing until it is full, and then stops", () => {
    const bank = new SnowBank(300, () => 10, 1, () => 40);
    expect(bank.isFull(0, 300)).toBe(false);
    for (let i = 0; i < 30 * 50; i++) bank.step(1 / 30, 10, 100);
    expect(bank.heightAt(150)).toBeCloseTo(25, 0);
    for (let i = 0; i < 30 * 100; i++) bank.step(1 / 30, 10, 100);
    expect(bank.heightAt(150)).toBeCloseTo(40);
    expect(bank.isFull(0, 300)).toBe(true);
  });

  it("keeps snow that settles, but lets a heap sink back", () => {
    const settled = new SnowBank(300, () => 10, 1, () => 40);
    const heaped = new SnowBank(300, () => 10, 1, () => 40);
    settled.settle(150, 700);
    heaped.heap(150, 700, 36);
    for (let i = 0; i < 30 * 200; i++) {
      settled.step(1 / 30, 10);
      heaped.step(1 / 30, 10);
    }
    expect(settled.heightAt(150)).toBeGreaterThan(17);
    expect(heaped.heightAt(150)).toBeCloseTo(10, 0);
  });

  it("never settles higher than full", () => {
    const bank = new SnowBank(300, () => 10, 1, () => 20);
    for (let i = 0; i < 200; i++) bank.settle(5, 300);
    expect(Math.max(...bank.heights)).toBeLessThanOrEqual(20);
  });

  it("carves only what is above the level", () => {
    const bank = new SnowBank(300, () => 10);
    expect(bank.carve(100, 200, 12)).toBe(0);
    expect(bank.carve(100, 200, 4)).toBeGreaterThan(0);
    expect(bank.heightAt(150)).toBe(4);
    expect(bank.heightAt(50)).toBe(10);
  });

  it("dents by pushing snow aside, not by losing it", () => {
    const bank = new SnowBank(300, () => 10);
    const before = total(bank);
    bank.dent(150, 20, 0.8);
    expect(bank.heightAt(150)).toBeLessThan(3);
    expect(bank.heightAt(120)).toBeGreaterThan(12);
    expect(total(bank) / before).toBeCloseTo(1, 1);
  });
});
