import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoStage } from "./demo-stage";
import { DragSelection } from "./drag-selection";

/** jsdom has no layout: a 300px demo, its words 50px apart on one line each. */
function layOut(this: Element) {
  switch (this.getAttribute("data-slot")) {
    case "list":
      return new DOMRect(0, 0, 100, 200);
    case "handle":
      return new DOMRect(100, 0, 12, 200);
    case "word": {
      const inList = this.closest("[data-slot=list]") !== null;
      const words = [...document.querySelectorAll("[data-slot=word]")];
      return new DOMRect(inList ? 10 : 120, (words.indexOf(this) % 20) * 10, 40, 10);
    }
    default:
      return new DOMRect(0, 0, 300, 200);
  }
}

let reportInView: (() => void)[] = [];

describe("DragSelection", () => {
  beforeEach(() => {
    reportInView = [];
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(layOut);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
          reportInView.push(() => report([{ isIntersecting: true }]));
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const show = () =>
    render(
      <DemoStage layout="pair">
        <DragSelection />
      </DemoStage>,
    );
  const page = () => document.documentElement.style;

  it("resizes with the handle, each version on its own", () => {
    show();
    const [wrong, right] = screen.getAllByRole("separator");
    fireEvent.pointerDown(wrong, { button: 0, clientX: 106 });
    fireEvent.pointerMove(window, { clientX: 150 });
    expect(wrong).toHaveAttribute("aria-valuenow", "50");
    expect(right).toHaveAttribute("aria-valuenow", "40");
    fireEvent.pointerMove(window, { clientX: 290 });
    expect(wrong).toHaveAttribute("aria-valuenow", "60");
    fireEvent.pointerUp(window);
    fireEvent.pointerMove(window, { clientX: 110 });
    expect(wrong).toHaveAttribute("aria-valuenow", "60");
  });

  it("keeps the handle where it was grabbed, instead of jumping to the pointer", () => {
    show();
    const [wrong] = screen.getAllByRole("separator");
    // The handle's center is at 106, so this grabs it 6px to the right.
    fireEvent.pointerDown(wrong, { button: 0, clientX: 112 });
    fireEvent.pointerMove(window, { clientX: 156 });
    expect(wrong).toHaveAttribute("aria-valuenow", "50");
  });

  it("drags without redrawing", () => {
    let redraws = 0;
    render(
      <Profiler id="demo" onRender={() => redraws++}>
        <DemoStage layout="plain">
          <DragSelection />
        </DemoStage>
      </Profiler>,
    );
    fireEvent.pointerDown(screen.getByRole("separator"), { button: 0, clientX: 106 });
    const before = redraws;
    for (let x = 110; x < 170; x++) fireEvent.pointerMove(window, { clientX: x });
    expect(redraws).toBe(before);
  });

  it("turns selecting off for the page only while dragging", () => {
    show();
    const right = screen.getAllByRole("separator")[1];
    fireEvent.pointerDown(right, { button: 0, clientX: 106 });
    expect(page().userSelect).toBe("none");
    fireEvent.pointerUp(window);
    expect(page().userSelect).toBe("");
  });

  it("leaves the wrong version's text selectable during the drag", () => {
    show();
    const [wrong, right] = screen.getAllByRole("separator");
    expect(wrong.parentElement).toHaveClass("select-text");
    expect(right.parentElement).not.toHaveClass("select-text");
  });

  it("turns selecting back on if it goes away mid-drag", () => {
    const { unmount } = show();
    fireEvent.pointerDown(screen.getAllByRole("separator")[0], { button: 0 });
    unmount();
    expect(page().userSelect).toBe("");
  });

  it("drops what before selected when the version changes", async () => {
    render(
      <DemoStage layout="switch">
        <DragSelection />
      </DemoStage>,
    );
    window.getSelection()!.selectAllChildren(screen.getByRole("list"));
    expect(window.getSelection()!.rangeCount).toBe(1);
    fireEvent.click(screen.getByRole("radio", { name: "After" }));
    expect(window.getSelection()!.rangeCount).toBe(0);
  });

  it("resizes from the keyboard", async () => {
    show();
    const [wrong] = screen.getAllByRole("separator");
    wrong.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(wrong).toHaveAttribute("aria-valuenow", "42");
    await userEvent.keyboard("{Home}{ArrowLeft}");
    expect(wrong).toHaveAttribute("aria-valuenow", "25");
  });

  it("on touch, plays the drag over and over and highlights only when wrong", async () => {
    const queue = new Map<number, FrameRequestCallback>();
    let id = 0;
    vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => {
      queue.set(++id, next);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (old: number) => queue.delete(old));
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    show();
    act(() => reportInView.forEach((report) => report()));

    const [wrong, right] = screen.getAllByRole("separator");
    const selected = (handle: Element) =>
      handle.parentElement!.querySelectorAll("[data-highlighted]").length;
    const seen = { wrong: 0, right: 0 };
    const widths = new Set<string>();
    let resizeCursorBeforePress = false;
    for (let now = 0; now < 12_000; now += 50) {
      await act(async () => {
        const due = [...queue.values()];
        queue.clear();
        due.forEach((next) => next(now));
      });
      const icon = document.querySelector("[data-slot=cursor] .lucide-move-horizontal");
      resizeCursorBeforePress ||= icon !== null && !icon.classList.contains("scale-90");
      seen.wrong = Math.max(seen.wrong, selected(wrong));
      seen.right = Math.max(seen.right, selected(right));
      widths.add(right.getAttribute("aria-valuenow")!);
    }
    expect(seen.wrong).toBeGreaterThan(3);
    expect(seen.right).toBe(0);
    expect(widths).toContain("60");
    expect(widths).toContain("25");
    expect(resizeCursorBeforePress).toBe(true);
  });
});
