import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { DemoStage, useDemoVersion, useShowNextVersion } from "./demo-stage";

function Probe() {
  const version = useDemoVersion();
  const [count, setCount] = useState(0);
  return (
    <button onClick={() => setCount(count + 1)}>
      {version} {count}
    </button>
  );
}

/** A demo that plays by itself, and is done with a version. */
function Looping() {
  const version = useDemoVersion();
  return <button onClick={useShowNextVersion()}>{version}</button>;
}

/** The demo's own button, not the mark that stands in for the switch on phones. */
const DEMO = /^(before|after)/;
const demo = () => screen.getByRole("button", { name: DEMO });

describe("DemoStage, switch", () => {
  afterEach(cleanup);

  it("starts on before, and hands the demo the version picked", async () => {
    render(<DemoStage layout="switch"><Probe /></DemoStage>);
    expect(screen.getByRole("radio", { name: "Before" })).toBeChecked();
    expect(demo()).toHaveTextContent("before 0");

    await userEvent.click(screen.getByRole("radio", { name: "After" }));
    expect(screen.getByRole("radio", { name: "After" })).toBeChecked();
    expect(demo()).toHaveTextContent("after 0");
  });

  it("keeps the demo's state when the version changes", async () => {
    render(<DemoStage layout="switch"><Probe /></DemoStage>);
    await userEvent.click(demo());
    await userEvent.click(screen.getByRole("radio", { name: "After" }));
    expect(demo()).toHaveTextContent("after 1");
  });

  it("starts over when the version shown is picked again", async () => {
    render(<DemoStage layout="switch"><Probe /></DemoStage>);
    await userEvent.click(demo());
    await userEvent.click(screen.getByRole("radio", { name: "Before" }));
    expect(demo()).toHaveTextContent("before 0");
  });

  it("switches with the arrow keys", async () => {
    render(<DemoStage layout="switch"><Probe /></DemoStage>);
    await userEvent.tab(); // the demo
    await userEvent.tab(); // the switch
    await userEvent.keyboard("{ArrowRight}");
    expect(demo()).toHaveTextContent("after");
    await userEvent.keyboard("{ArrowLeft}");
    expect(demo()).toHaveTextContent("before");
  });

  it("lets a demo flip it, back and forth", async () => {
    render(<DemoStage layout="switch"><Looping /></DemoStage>);
    await userEvent.click(demo());
    expect(screen.getByRole("radio", { name: "After" })).toBeChecked();
    await userEvent.click(demo());
    expect(screen.getByRole("radio", { name: "Before" })).toBeChecked();
  });

  it("switches each demo on its own", async () => {
    render(
      <>
        <DemoStage layout="switch"><Probe /></DemoStage>
        <DemoStage layout="switch"><Probe /></DemoStage>
      </>,
    );
    await userEvent.click(screen.getAllByRole("radio", { name: "After" })[0]);
    const [first, second] = screen.getAllByRole("button", { name: DEMO });
    expect(first).toHaveTextContent("after");
    expect(second).toHaveTextContent("before");
  });

  it("trades the switch for one mark on phones, which flips the version", async () => {
    const { container } = render(
      <DemoStage layout="switch"><Looping /></DemoStage>,
    );
    // jsdom applies no media queries, so this reads the classes that hide each.
    expect(screen.getByRole("radiogroup").parentElement).toHaveClass("max-sm:hidden");
    const toRight = screen.getByRole("button", { name: "Show the right version" });
    expect(toRight.parentElement).toHaveClass("sm:hidden");
    expect(container.querySelectorAll(".lucide-x")).toHaveLength(1);
    expect(container.querySelector(".lucide-check")).toBeNull();

    await userEvent.click(toRight);
    expect(screen.getByRole("radio", { name: "After" })).toBeChecked();
    expect(container.querySelector(".lucide-x")).toBeNull();
    expect(container.querySelectorAll(".lucide-check")).toHaveLength(1);
  });
});

describe("DemoStage, pair", () => {
  afterEach(cleanup);

  it("shows the wrong and the right version, each with its own state", async () => {
    render(<DemoStage layout="pair"><Probe /></DemoStage>);
    const wrong = within(screen.getByRole("group", { name: "Wrong" }));
    const right = within(screen.getByRole("group", { name: "Right" }));

    await userEvent.click(right.getByRole("button"));
    expect(wrong.getByRole("button")).toHaveTextContent("before 0");
    expect(right.getByRole("button")).toHaveTextContent("after 1");
  });

  /** jsdom applies no media queries, so this reads the class that hides one. */
  const shownOnPhones = () =>
    screen
      .getAllByRole("group")
      .filter((side) => !side.classList.contains("max-sm:hidden"))
      .map((side) => side.getAttribute("aria-label"));

  it("on phones, shows one at a time: wrong first, then the one picked", async () => {
    render(<DemoStage layout="pair"><Probe /></DemoStage>);
    expect(shownOnPhones()).toEqual(["Wrong"]);
    await userEvent.click(screen.getByRole("button", { name: "Show the right version" }));
    expect(shownOnPhones()).toEqual(["Right"]);
  });

  it("on phones, lets a demo move on to the other version", async () => {
    render(<DemoStage layout="pair"><Looping /></DemoStage>);
    await userEvent.click(screen.getByRole("button", { name: "before" }));
    expect(shownOnPhones()).toEqual(["Right"]);
    await userEvent.click(screen.getByRole("button", { name: "after" }));
    expect(shownOnPhones()).toEqual(["Wrong"]);
  });
});

describe("DemoStage, plain", () => {
  afterEach(cleanup);

  it("stays on its version when a demo asks for the next", async () => {
    render(<DemoStage layout="plain"><Looping /></DemoStage>);
    await userEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveTextContent("after");
  });

  it("shows one finished version, with nothing to compare", () => {
    render(<DemoStage layout="plain"><Probe /></DemoStage>);
    expect(screen.getByRole("button")).toHaveTextContent("after 0");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("group")).toBeNull();
  });
});
