import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startSnow } from "./engine";
import { keptScene } from "./scene";

// Painting is checked by eye; jsdom has no canvas to paint on.
vi.mock("./draw", () => {
  const nothing = () => {};
  return {
    drawArms: nothing,
    drawBall: nothing,
    drawBank: nothing,
    drawCap: nothing,
    drawFace: nothing,
    drawFallenScarf: nothing,
    drawPiece: nothing,
    drawScarf: nothing,
    makePaints: vi.fn(() => ({})),
  };
});

const root = document.documentElement;

const makeCanvases = () => {
  const context = new Proxy(
    {},
    { get: () => () => {}, set: () => true },
  ) as CanvasRenderingContext2D;
  const make = () => {
    const canvas = document.createElement("canvas");
    canvas.getContext = (() => context) as unknown as typeof canvas.getContext;
    return canvas;
  };
  return { back: make(), ledge: make(), front: make() };
};

const move = (clientX: number, clientY: number) =>
  document.body.dispatchEvent(
    new PointerEvent("pointermove", {
      clientX,
      clientY,
      pointerType: "mouse",
      isPrimary: true,
      bubbles: true,
    }),
  );

const placeLedge = (x: number) => {
  const ledge = document.querySelector("ul")!;
  ledge.getBoundingClientRect = () => new DOMRect(x, 300, 600, 200);
};

const rollSnow = () => {
  for (let x = 160; x < 400; x += 6) move(x, 297);
};

describe("startSnow", () => {
  let stop = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.spyOn(root, "clientWidth", "get").mockReturnValue(800);
    document.body.innerHTML = "<main><ul data-snow-ledge></ul></main>";
    placeLedge(100);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("marks the page while it snows, and only then", () => {
    stop = startSnow(makeCanvases());
    expect(root.dataset.snowing).toBe("");
    stop();
    expect(root.dataset.snowing).toBeUndefined();
    const nextFrame = vi.spyOn(window, "requestAnimationFrame");
    vi.advanceTimersByTime(500);
    expect(nextFrame).not.toHaveBeenCalled();
  });

  it("leaves nothing running, whenever it is stopped", () => {
    // Between frames it waits on a timer or on the browser, depending on when.
    for (let offset = 0; offset < 45; offset += 5) {
      stop = startSnow(makeCanvases());
      vi.advanceTimersByTime(3000 + offset);
      stop();
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it("does nothing where canvas isn't supported", () => {
    const canvases = makeCanvases();
    canvases.front.getContext = () => null;
    stop = startSnow(canvases);
    expect(root.dataset.snowing).toBeUndefined();
  });

  it("lays its canvas over the ledge", () => {
    const canvases = makeCanvases();
    stop = startSnow(canvases);
    vi.advanceTimersByTime(100);
    expect(canvases.ledge).not.toHaveClass("hidden");
    expect(canvases.ledge.style.display).toBe("");
    expect(canvases.ledge.style.transform).toBe("translate(60px, 110px)");
  });

  it("keeps what the visitor built when it stops", () => {
    stop = startSnow(makeCanvases());
    vi.advanceTimersByTime(100);
    rollSnow();
    vi.advanceTimersByTime(100);
    stop();
    expect(keptScene(window.location.pathname)?.balls.length).toBeGreaterThan(0);
  });

  it("keeps nothing for a visitor who didn't touch the snow", () => {
    stop = startSnow(makeCanvases());
    vi.advanceTimersByTime(500);
    stop();
    expect(keptScene(window.location.pathname)).toBeNull();
  });

  it("keeps it when the section goes away, and follows the next one", () => {
    const canvases = makeCanvases();
    stop = startSnow(canvases);
    vi.advanceTimersByTime(100);
    rollSnow();
    vi.advanceTimersByTime(3000);
    document.querySelector("ul")!.remove();
    vi.advanceTimersByTime(500);
    expect(canvases.ledge).toHaveClass("hidden");
    expect(keptScene(window.location.pathname)).not.toBeNull();

    document.body.innerHTML = "<main><ul data-snow-ledge></ul></main>";
    placeLedge(150);
    vi.advanceTimersByTime(500);
    expect(canvases.ledge).not.toHaveClass("hidden");
    expect(canvases.ledge.style.transform).toBe("translate(110px, 110px)");
  });
});
