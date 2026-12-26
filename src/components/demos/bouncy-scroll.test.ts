import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bouncyScroll } from "./bouncy-scroll";

/** A 250px window on a 360px page, so it scrolls 110px. */
describe("bouncyScroll", () => {
  let view: HTMLElement;
  let scroll: ReturnType<typeof bouncyScroll>;
  let past: number[];

  beforeEach(() => {
    view = document.createElement("div");
    const page = document.createElement("div");
    Object.defineProperty(view, "clientHeight", { value: 250 });
    Object.defineProperty(page, "offsetHeight", { value: 360 });
    document.body.append(view);
    past = [];
    scroll = bouncyScroll(view, page, (_, by) => past.push(by));
  });
  afterEach(() => {
    scroll.stop();
    view.remove();
  });

  /** Turns the wheel at `at` ms. Returns whether the demo kept it. */
  const wheel = (deltaY: number, at: number, target: Element = view, more = {}) => {
    const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true, ...more });
    Object.defineProperty(event, "timeStamp", { value: at });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("gets harder to pull the further past an end it is", () => {
    scroll.pullTo(-50);
    scroll.pullTo(-100);
    const [first, second] = past.map(Math.abs);
    expect(first).toBeGreaterThan(20);
    expect(first).toBeLessThan(50);
    expect(second - first).toBeLessThan(first);
    // Grabbed again, it carries on from the same pull.
    expect(scroll.at()).toBeCloseTo(-100);
  });

  it("scrolls inside, and springs back past an end", async () => {
    expect(wheel(30, 1000)).toBe(true);
    expect(scroll.at()).toBe(30);
    scroll.pullTo(200);
    expect(scroll.at()).toBeCloseTo(200);
    scroll.letGo(0);
    await vi.waitFor(() => expect(scroll.at()).toBe(110), 3000);
  });

  it("coasts on when let go of inside", async () => {
    scroll.pullTo(40);
    scroll.letGo(100);
    await vi.waitFor(() => expect(scroll.at()).toBeCloseTo(72.5, 0), 3000);
  });

  it("bounces once, then lets the next scroll through to the article", () => {
    expect(wheel(-20, 1000)).toBe(true);
    expect(past.at(-1)).toBeLessThan(0);
    // The same scroll's momentum is dropped, even once it has bounced.
    for (let at = 1020; at < 1500; at += 20) expect(wheel(-10, at)).toBe(true);
    expect(wheel(-20, 2000)).toBe(false);
    expect(wheel(-20, 2020)).toBe(false);
    // Turning around scrolls the demo again.
    expect(wheel(20, 2500)).toBe(true);
  });

  it("bounces a flick at its own speed, but never far", async () => {
    const flick = async (delta: number, start: number) => {
      past = [];
      scroll.pullTo(60);
      for (let at = start; at < start + 400; at += 16) wheel(delta, at);
      await vi.waitFor(() => expect(Math.max(...past)).toBeGreaterThan(5), 3000);
      await vi.waitFor(() => expect(scroll.at()).toBe(110), 3000);
      return Math.max(...past);
    };
    const gentle = await flick(10, 1000);
    const hard = await flick(50, 5000);
    expect(hard).toBeGreaterThan(gentle);
    expect(hard).toBeLessThan(45);
  });

  it("never holds a wheel that doesn't stop turning", () => {
    let at = 1000;
    while (wheel(-20, at) && at < 5000) at += 50;
    expect(at).toBeLessThan(2200);
  });

  it("leaves a scroll that began on the article alone", () => {
    wheel(20, 1000, document.body);
    expect(wheel(20, 1050)).toBe(false);
    expect(scroll.at()).toBe(0);
    expect(wheel(20, 1500)).toBe(true);
  });

  it("leaves zooming and sideways scrolling alone", () => {
    expect(wheel(20, 1000, view, { ctrlKey: true })).toBe(false);
    expect(wheel(5, 2000, view, { deltaX: 40 })).toBe(false);
  });
});
