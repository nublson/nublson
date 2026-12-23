import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SnowToggle } from "./snow-toggle";

function setup(
  date: Date,
  reducedMotion = false,
  toFake: ("Date" | "setTimeout")[] = ["Date"],
) {
  vi.useFakeTimers({ toFake, now: date });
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

  it("goes away at midnight when the season ends, in a tab left open", () => {
    setup(new Date(2027, 0, 6, 23, 59), false, ["Date", "setTimeout"]);
    expect(screen.getByRole("button")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("catches up with the date when the tab comes back", () => {
    setup(new Date(2026, 10, 30));
    expect(screen.queryByRole("button")).toBeNull();
    vi.setSystemTime(new Date(2026, 11, 1));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByRole("button")).toBeInTheDocument();
  });

  it("is gone out of season", () => {
    setup(new Date(2027, 0, 7));
    expect(screen.queryByRole("button")).toBeNull();
  });
});
