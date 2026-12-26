import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MotionGlobalConfig } from "motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoStage } from "./demo-stage";
import { FixedFrame } from "./fixed-frame";

let reportInView: () => void;

describe("FixedFrame", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
          reportInView = () => report([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(250);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(360);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    MotionGlobalConfig.skipAnimations = false;
  });

  const show = () =>
    render(
      <DemoStage layout="switch">
        <FixedFrame />
      </DemoStage>,
    );
  const slot = (name: string) =>
    document.querySelector<HTMLElement>(`[data-slot=${name}]`)!;

  it("moves the frame with the page before, and leaves it alone after", async () => {
    show();
    expect(slot("frame").style.transform).toContain("--past");
    await userEvent.click(screen.getByRole("radio", { name: "After" }));
    expect(slot("frame").style.transform).toBe("");
  });

  it("on touch, pulls past the top and the bottom in each version", async () => {
    // The test runs faster than time, so springs settle at once.
    MotionGlobalConfig.skipAnimations = true;
    let next: FrameRequestCallback | undefined;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      next = callback;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => (next = undefined));
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    show();
    act(() => reportInView());

    const seen: string[] = [];
    for (let now = 0; now < 14_000; now += 50) {
      await act(async () => {
        next?.(now);
        // Motion settles on its own frames, which need a little real time.
        await new Promise((resolve) => setTimeout(resolve, 3));
      });
      const past = parseFloat(slot("frame").style.getPropertyValue("--past") || "0");
      const version = screen.getByRole<HTMLInputElement>("radio", { checked: true }).value;
      const state = `${version} ${past > 20 ? "top" : past < -20 ? "bottom" : ""}`;
      if (!state.endsWith(" ") && seen.at(-1) !== state) seen.push(state);
    }
    expect(seen).toEqual(["before top", "before bottom", "after top", "after bottom"]);
  });
});
