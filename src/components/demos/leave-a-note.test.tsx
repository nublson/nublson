import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoStage } from "./demo-stage";
import { LeaveANote } from "./leave-a-note";

describe("LeaveANote", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const show = () =>
    render(
      <DemoStage layout="plain">
        <LeaveANote />
      </DemoStage>,
    );
  const part = (name: string) =>
    screen.getByRole("button", { name: `Leave a note on ${name}` });
  const field = () => screen.queryByRole("textbox");
  const words = (text: string) => screen.queryByRole("button", { name: text });
  const write = async (name: string, text: string) => {
    await userEvent.click(part(name));
    await userEvent.keyboard(text);
  };

  it("opens a field on the part clicked, ready to type in", async () => {
    show();
    await userEvent.click(part("Badge"));
    expect(field()).toHaveAccessibleName("Your note on Badge");
    expect(field()).toHaveFocus();
  });

  it("turns the words into a note that shows what the agent gets", async () => {
    show();
    await write("InviteButton", "Hard to read{Enter}");
    expect(field()).toBeNull();
    const note = words("Hard to read")!;
    expect(note).toHaveFocus();
    expect(note).toHaveAttribute("aria-expanded", "true");
    expect(note).toHaveAccessibleDescription(/InviteButton/);
    expect(note).toHaveAccessibleDescription(/invite-button\.tsx:7:5/);
    expect(note).toHaveAccessibleDescription(/note Hard to read/);
    expect(note).toHaveAccessibleDescription(/box x 0, y 0, 0 × 0/);
    expect(note).toHaveAccessibleDescription(/background-color:/);
  });

  it("doesn't send an empty note", async () => {
    show();
    await write("Badge", "   {Enter}");
    expect(field()).toBeInTheDocument();
    await userEvent.click(part("Guests"));
    expect(field()).toHaveAccessibleName("Your note on Guests");
    expect(document.querySelectorAll("[data-slot=note]")).toHaveLength(1);
  });

  it("keeps words not sent when the reader points somewhere else", async () => {
    show();
    await write("Badge", "Center this");
    await userEvent.click(part("Guests"));
    expect(words("Center this")).toHaveAttribute("aria-expanded", "false");
    expect(field()).toHaveValue("");
  });

  it("opens the note a part already has, from the part or the note", async () => {
    show();
    await write("Badge", "Center this{Enter}{Escape}");
    expect(words("Center this")).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(part("Badge"));
    expect(field()).toBeNull();
    expect(words("Center this")).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(words("Center this")!);
    expect(words("Center this")).toHaveAttribute("aria-expanded", "false");
  });

  it("removes a note, and gives the focus back to its part", async () => {
    show();
    await write("Badge", "Center this{Enter}");
    await userEvent.click(words("Remove")!);
    expect(words("Center this")).toBeNull();
    expect(part("Badge")).toHaveFocus();
  });

  it("moves the focus to the words when Escape closes what holds it", async () => {
    show();
    await write("Badge", "Center this{Enter}{Tab}");
    expect(words("Remove")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(words("Center this")).toHaveAttribute("aria-expanded", "false");
    expect(words("Center this")).toHaveFocus();
  });

  it("drops a note being written with Escape", async () => {
    show();
    await write("Badge", "Cen{Escape}");
    expect(field()).toBeNull();
    expect(words("Cen")).toBeNull();
    expect(part("Badge")).toHaveFocus();
  });

  it("works from the keyboard alone", async () => {
    show();
    part("TripHeader").focus();
    await userEvent.keyboard("{Enter}Tighten this{Enter}");
    expect(words("Tighten this")).toHaveAttribute("aria-expanded", "true");
  });

  it("offers ready answers that send in one tap", async () => {
    show();
    await userEvent.click(part("Badge"));
    await userEvent.click(words("Sits too high")!);
    expect(words("Sits too high")).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps a long note inside a frame narrower than its card", async () => {
    // jsdom has no layout: a 288px frame, and pieces that take what they want.
    const size = (name: string, get: (this: HTMLElement) => unknown) =>
      vi
        .spyOn(HTMLElement.prototype, name as "offsetWidth", "get")
        .mockImplementation(get as () => number);
    size("offsetParent", function () {
      return this.closest("[data-part]") ? null : document.body;
    });
    size("offsetWidth", function () {
      return Math.min(296, parseFloat(this.style.maxWidth) || 296);
    });
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(288);
    show();
    const url = "https://example.com/workspaces/acme/projects/q3-launch";
    await write("TripHeader", `${url}{Enter}`);
    const card = document.querySelector<HTMLElement>("[data-slot=context]")!;
    expect(card.style.maxWidth).toBe("272px");
    expect(words(url)).toHaveAttribute("dir", "auto");
  });

  it("keeps two on one page apart", async () => {
    const { container } = render(
      <>
        <LeaveANote />
        <LeaveANote />
      </>,
    );
    const [first, second] = [...container.children] as HTMLElement[];
    for (const [demo, text] of [
      [first, "One"],
      [second, "Two"],
    ] as const) {
      await userEvent.click(
        within(demo).getByRole("button", { name: "Leave a note on Badge" }),
      );
      await userEvent.keyboard(`${text}{Enter}`);
    }
    const ids = [...container.querySelectorAll("[id]")].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(within(first).queryByText("Two")).toBeNull();
    expect(within(second).getByRole("button", { name: "Two" })).toBeVisible();
  });
});
