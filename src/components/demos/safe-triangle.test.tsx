import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoStage } from "./demo-stage";
import { inTriangle, SafeTriangle } from "./safe-triangle";

/** jsdom has no layout: a 180px menu of 32px rows, a submenu 4px to its right. */
function layOut(this: Element) {
  const row = (element: Element) =>
    [...element.parentElement!.children].indexOf(element);
  const box = (x: number, y: number, width: number, height: number) =>
    new DOMRect(x, y, width, height);
  switch (this.getAttribute("data-slot")) {
    case "menu":
      return box(0, 0, 180, 192);
    case "item":
      return box(0, row(this) * 32, 180, 32);
    case "submenu":
      return box(
        184,
        row(this.parentElement!) * 32,
        216,
        this.firstElementChild!.children.length * 32,
      );
    case "subitem": {
      const item = this.closest("[data-slot=item]")!;
      return box(184, (row(item) + row(this)) * 32, 216, 32);
    }
    default:
      return box(0, 0, 400, 234);
  }
}

const move = (x: number, y: number) =>
  fireEvent.pointerMove(screen.getByRole("list", { name: "Sidebar" }), {
    clientX: x,
    clientY: y,
    pointerType: "mouse",
  });
const submenu = (name: string) => screen.queryByRole("list", { name });
const triangle = () => document.querySelector("[data-slot=triangle]");

/** From Projects down across Calendar, towards the submenu's last items. */
const cutTheCorner = () => {
  move(90, 48);
  move(100, 56);
  move(112, 68);
};

describe("inTriangle", () => {
  it("tells inside from outside, whichever way the corners run", () => {
    const [a, b, c] = [{ x: 0, y: 5 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
    expect(inTriangle({ x: 5, y: 5 }, [a, b, c])).toBe(true);
    expect(inTriangle({ x: 5, y: 5 }, [a, c, b])).toBe(true);
    expect(inTriangle({ x: 1, y: 9 }, [a, b, c])).toBe(false);
  });
});

/** Tells the demo whether it's in view. */
let scrollIntoView: (visible: boolean) => void;

/** Runs animation frames by hand, `gap` ms apart, until `ms` have passed. */
let now = 0;
let frame: FrameRequestCallback | undefined;
const playFor = async (ms: number, gap = 50, onFrame?: () => void) => {
  for (const end = now + ms; now < end; now += gap) {
    await act(async () => {
      const next = frame;
      frame = undefined;
      next?.(now);
    });
    onFrame?.();
  }
};

const show = () =>
  render(
    <DemoStage layout="switch">
      <SafeTriangle />
    </DemoStage>,
  );

describe("SafeTriangle", () => {
  beforeEach(() => {
    frame = undefined;
    vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => {
      frame = next;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      frame = undefined;
    });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
          scrollIntoView = (visible) =>
            act(() => report([{ isIntersecting: visible }]));
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      layOut,
    );
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const showTo = (reader: "mouse" | "touch") => {
    vi.stubGlobal("matchMedia", () => ({
      matches: reader === "touch",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    show();
  };
  const shown = () =>
    screen.getByRole<HTMLInputElement>("radio", { checked: true }).value;
  const after = () => userEvent.click(screen.getByRole("radio", { name: "After" }));

  it("before, loses the submenu to the item on the way", () => {
    showTo("mouse");
    cutTheCorner();
    expect(submenu("Projects")).toBeNull();
    expect(triangle()).toBeNull();
  });

  it("after, keeps the submenu open on the way, and draws why", async () => {
    showTo("mouse");
    await after();
    cutTheCorner();
    expect(submenu("Projects")).toBeInTheDocument();
    expect(triangle()).not.toHaveAttribute("data-arrived");
    const drawn = triangle()!.innerHTML;
    move(130, 90);
    expect(triangle()!.innerHTML).toBe(drawn); // it stays put on the way

    move(250, 170);
    expect(submenu("Projects")).toBeInTheDocument();
    expect(triangle()).toHaveAttribute("data-arrived");
  });

  it("takes the triangle away when Before is picked with the pointer still", async () => {
    showTo("mouse");
    await after();
    move(90, 48);
    move(100, 50);
    expect(triangle()).toBeInTheDocument();
    await userEvent.keyboard("{ArrowLeft}");
    expect(shown()).toBe("before");
    expect(triangle()).toBeNull();
  });

  it("after, draws the triangle from the pointer itself", async () => {
    showTo("mouse");
    await after();
    move(90, 48);
    move(100, 50);
    const corner = triangle()!
      .querySelector("polyline")!
      .getAttribute("points")!
      .split(" ")[1];
    expect(corner).toBe("100,50");
  });

  it("after, keeps it open for a hand moving a pixel at a time", async () => {
    showTo("mouse");
    await after();
    for (let i = 0; i <= 40; i++) move(90 + i, 48 + i);
    expect(submenu("Projects")).toBeInTheDocument();
  });

  it("after, still switches at once when moving straight down", async () => {
    showTo("mouse");
    await after();
    move(90, 48);
    move(90, 56);
    move(90, 80);
    expect(submenu("Projects")).toBeNull();
    move(90, 144);
    expect(submenu("Team")).toBeInTheDocument();
  });

  it("after, switches at once when coming back from the submenu", async () => {
    showTo("mouse");
    await after();
    cutTheCorner();
    move(250, 110);
    move(150, 110);
    expect(submenu("Projects")).toBeNull();
  });

  it("after, gives in to a pointer that rests on another item", async () => {
    showTo("mouse");
    await after();
    vi.useFakeTimers();
    cutTheCorner();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(submenu("Projects")).toBeNull();
  });

  it("opens and closes from the keyboard", async () => {
    showTo("mouse");
    screen.getByRole("button", { name: "Projects" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(submenu("Projects")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(submenu("Projects")).toBeNull();
  });

  it.each([50, 400])(
    "plays both versions over and over, with frames %i ms apart",
    async (gap) => {
      showTo("touch");
      scrollIntoView(true);
      const runs: { version: string; opened: number }[] = [];
      let wasOpen = false;
      await playFor(700 * gap, gap, () => {
        if (runs.at(-1)?.version !== shown()) {
          runs.push({ version: shown(), opened: 0 });
        }
        const isOpen = submenu("Projects") !== null;
        if (isOpen && !wasOpen) runs.at(-1)!.opened++;
        wasOpen = isOpen;
      });
      // Before, the submenu is lost on the way and has to be opened again.
      expect(runs.slice(0, 4)).toEqual([
        { version: "before", opened: 2 },
        { version: "after", opened: 1 },
        { version: "before", opened: 2 },
        { version: "after", opened: 1 },
      ]);
    },
    10_000,
  );

  it("plays only while it's in view", () => {
    showTo("touch");
    expect(frame).toBeUndefined();
    scrollIntoView(true);
    expect(frame).toBeDefined();
    scrollIntoView(false);
    expect(frame).toBeUndefined();
  });

  it("pauses with a tap, and carries on from there with another", async () => {
    showTo("touch");
    scrollIntoView(true);
    const at = () =>
      document.querySelector<SVGElement>("[data-slot=cursor]")!.style
        .transform;
    await playFor(2450); // cutting the corner
    const paused = at();
    expect(submenu("Projects")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Projects" }));
    expect(frame).toBeUndefined();
    now += 60_000;
    fireEvent.click(screen.getByText("Inbox"));
    await playFor(50);
    expect(at()).toBe(paused);
    expect(submenu("Projects")).toBeInTheDocument();
    await playFor(150);
    expect(at()).not.toBe(paused);
  });

  it("pauses and carries on from the keyboard", async () => {
    showTo("touch");
    scrollIntoView(true);
    screen.getByRole("button", { name: "Pause demo" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(frame).toBeUndefined();
    expect(screen.getByRole("button", { name: "Play demo" })).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(frame).toBeDefined();
  });

  it("plays the version picked while it's paused", async () => {
    showTo("touch");
    scrollIntoView(true);
    fireEvent.click(screen.getByText("Inbox"));
    await after();
    expect(frame).toBeDefined();
    expect(shown()).toBe("after");
  });

  it("moves the cursor without redrawing the menu", async () => {
    const onRender = vi.fn();
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    render(
      <Profiler id="demo" onRender={onRender}>
        <SafeTriangle />
      </Profiler>,
    );
    scrollIntoView(true);
    onRender.mockClear();
    await playFor(6000, 10); // a whole "before", 600 frames
    expect(onRender.mock.calls.length).toBeLessThan(30);
  });

  it("never plays for a reader who can hover", () => {
    showTo("mouse");
    scrollIntoView(true);
    expect(frame).toBeUndefined();
  });
});
