import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SnowToggle } from "./snow-toggle";

function setup(date: Date, reducedMotion = false) {
  vi.useFakeTimers({ toFake: ["Date"], now: date });
  vi.stubGlobal("matchMedia", () => ({
    matches: reducedMotion,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  render(<SnowToggle />);
}

const CHRISTMAS = new Date(2026, 11, 25);

describe("SnowToggle", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is on by default in season, and remembers being turned off", async () => {
    setup(CHRISTMAS);
    const toggle = screen.getByRole("button", { name: "Snow" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(localStorage.getItem("snow")).toBe("off");
  });

  it("starts off for reduced motion", () => {
    setup(CHRISTMAS, true);
    expect(screen.getByRole("button", { name: "Snow" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("is gone out of season", () => {
    setup(new Date(2027, 0, 7));
    expect(screen.queryByRole("button")).toBeNull();
  });
});
