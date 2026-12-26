import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoStage } from "./demo-stage";
import { ModalJump } from "./modal-jump";

let reportInView: () => void;

describe("ModalJump", () => {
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
        <ModalJump />
      </DemoStage>,
    );
  const share = () => screen.getByText("Share");
  const done = () => screen.getByText("Done");
  const gutter = () => document.querySelector("[data-slot=gutter]")!;
  const thumb = () => document.querySelector("[data-slot=thumb]")!;
  const kept = () => document.querySelector("[data-slot=kept]")!;
  const isOpen = () => !screen.getByRole("dialog", { hidden: true }).closest("[inert]");
  const pick = (name: string) => userEvent.click(screen.getByRole("radio", { name }));

  it("before, gives the scrollbar's space to the page while the modal is open", async () => {
    show();
    expect(gutter()).not.toHaveClass("w-0");
    await userEvent.click(share());
    expect(isOpen()).toBe(true);
    expect(gutter()).toHaveClass("w-0");
    await userEvent.click(done());
    expect(isOpen()).toBe(false);
    expect(gutter()).not.toHaveClass("w-0");
  });

  it("after, keeps the space, without the scrollbar", async () => {
    show();
    await pick("After");
    await userEvent.click(share());
    expect(isOpen()).toBe(true);
    expect(gutter()).not.toHaveClass("w-0");
    expect(thumb()).toHaveClass("invisible");
    expect(kept()).not.toHaveClass("opacity-0");
    await userEvent.click(done());
    expect(kept()).toHaveClass("opacity-0");
  });

  it("moves the focus in and back out, and closes with Escape", async () => {
    show();
    await userEvent.click(share());
    expect(done()).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(isOpen()).toBe(false);
    expect(share()).toHaveFocus();
  });

  it("closes when the version changes, and stays closed on the way back", async () => {
    show();
    await userEvent.click(share());
    await pick("After");
    expect(isOpen()).toBe(false);
    expect(screen.getByRole("radio", { name: "After" })).toHaveFocus();
    await pick("Before");
    expect(isOpen()).toBe(false);
  });

  it("on touch, opens and closes once per version, over and over", async () => {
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
    fireEvent.click(share()); // Pauses it instead of opening the modal.
    expect(isOpen()).toBe(false);
    fireEvent.click(share());

    const seen: string[] = [];
    for (let now = 0; now < 22_000; now += 50) {
      await act(async () => next?.(now));
      const version = screen.getByRole<HTMLInputElement>("radio", { checked: true }).value;
      const state = `${version} ${isOpen() ? "open" : "closed"}`;
      if (seen.at(-1) !== state) seen.push(state);
    }
    expect(seen.slice(0, 7)).toEqual([
      "before closed",
      "before open",
      "before closed",
      "after closed",
      "after open",
      "after closed",
      "before closed",
    ]);
    expect(document.body).toHaveFocus();
  });
});
