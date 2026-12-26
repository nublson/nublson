import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoStage } from "./demo-stage";
import { InputZoom } from "./input-zoom";

let reportInView: () => void;

describe("InputZoom", () => {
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
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const show = () =>
    render(
      <DemoStage layout="switch">
        <InputZoom />
      </DemoStage>,
    );
  const slot = (name: string) =>
    document.querySelector<HTMLElement>(`[data-slot=${name}]`)!;
  const isZoomed = () => slot("page").style.transform !== "scale(1)";
  const isTyping = () => !slot("keyboard").hasAttribute("inert");
  const pick = (name: string) => userEvent.click(screen.getByRole("radio", { name }));

  it("before, zooms in on the field and stays there, until it's picked again", async () => {
    show();
    await userEvent.click(slot("field"));
    expect([isTyping(), isZoomed()]).toEqual([true, true]);
    expect(slot("field")).toHaveTextContent("you@example.com");
    await vi.waitFor(() => expect(slot("field")).toHaveTextContent("hi@example.com"), 4000);

    await userEvent.click(slot("done"));
    expect([isTyping(), isZoomed()]).toEqual([false, true]);
    expect(slot("field")).toHaveFocus();

    await pick("Before");
    expect(isZoomed()).toBe(false);
    expect(slot("field")).toHaveTextContent("you@example.com");
  });

  it("after, opens the keyboard at the same scale", async () => {
    show();
    await userEvent.click(slot("field"));
    await pick("After");
    expect([isTyping(), isZoomed()]).toEqual([false, false]);
    await userEvent.click(slot("field"));
    expect([isTyping(), isZoomed()]).toEqual([true, false]);
    expect(slot("field").style.fontSize).toBe("16px");
  });

  it("on touch, has a real field small enough to zoom only before", async () => {
    show();
    const field = () => screen.getByRole("textbox", { name: /email/i });
    expect(field().style.fontSize).toBe("13px");
    await userEvent.type(field(), "hi{Enter}");
    expect(field()).not.toHaveFocus();

    await pick("After");
    expect(field().style.fontSize).toBe("16px");
    expect(field()).toHaveValue("");
  });

  it("with a mouse, taps, types and closes in each version", async () => {
    let next: FrameRequestCallback | undefined;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      next = callback;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => (next = undefined));
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.startsWith("(hover: hover)"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    show();
    act(() => reportInView());

    const seen: string[] = [];
    for (let now = 0; now < 18_000; now += 50) {
      await act(async () => next?.(now));
      const version = screen.getByRole<HTMLInputElement>("radio", { checked: true }).value;
      const state = `${version}${isTyping() ? " typing" : ""}${isZoomed() ? " zoomed" : ""}`;
      if (seen.at(-1) !== state) seen.push(state);
    }
    expect(seen.slice(0, 8)).toEqual([
      "before",
      "before typing zoomed",
      "before zoomed",
      // It zooms back out first, so only the text's size changes with the version.
      "before",
      "after",
      "after typing",
      "after",
      "before",
    ]);
  });
});
