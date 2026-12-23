import { describe, expect, it } from "vitest";
import { isHolidaySeason } from "./season";

describe("isHolidaySeason", () => {
  it.each([
    ["30 November", new Date(2026, 10, 30, 23, 59), false],
    ["1 December", new Date(2026, 11, 1), true],
    ["31 December", new Date(2026, 11, 31, 23, 59), true],
    ["6 January", new Date(2027, 0, 6, 23, 59), true],
    ["7 January", new Date(2027, 0, 7), false],
    ["6 July", new Date(2027, 6, 6), false],
  ])("%s", (_label, date, expected) => {
    expect(isHolidaySeason(date)).toBe(expected);
  });
});
