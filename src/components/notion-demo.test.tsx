import { cleanup, render, screen } from "@testing-library/react";
import type { DemoFrameProps } from "notionic";
import { afterEach, describe, expect, it } from "vitest";
import { NotionDemo } from "./notion-demo";

const show = (name: string) =>
  render(
    <NotionDemo {...({ name, caption: [], context: {} } as unknown as DemoFrameProps)}>
      demo
    </NotionDemo>,
  );

describe("NotionDemo", () => {
  afterEach(cleanup);

  it("says what to tap in a demo readers tap on phones", () => {
    show("input-zoom");
    expect(screen.getByText(/tap the icon to toggle/i)).toHaveClass("hidden");
  });

  it("has no caption when there's nothing to say", () => {
    const { container } = show("drag-selection");
    expect(container.querySelector("figcaption")).toBeNull();
  });
});
