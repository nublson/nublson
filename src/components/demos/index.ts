import type { Demos } from "notionic";
import type { DemoLayout } from "./demo-stage";
import { DragSelection } from "./drag-selection";
import { FixedFrame } from "./fixed-frame";
import { InputZoom } from "./input-zoom";
import { LeaveANote } from "./leave-a-note";
import { ModalJump } from "./modal-jump";
import { SafeTriangle } from "./safe-triangle";

interface DemoEntry {
  component: Demos[string];
  layout: DemoLayout;
  /**
   * What to tap, for a demo that doesn't play by itself on phones. There it takes
   * the place of the embed's caption.
   */
  phoneHint?: string;
}

/**
 * Every demo articles can use, by name. In Notion, an embed of a URL ending in
 * `/demos/<name>` renders the demo there, with the embed's caption below it.
 * Any post can use any demo, more than once, so a demo must not use fixed ids.
 */
const registry: Record<string, DemoEntry> = {
  "safe-triangle": { component: SafeTriangle, layout: "switch" },
  "drag-selection": { component: DragSelection, layout: "switch" },
  "modal-jump": { component: ModalJump, layout: "switch" },
  "fixed-frame": { component: FixedFrame, layout: "switch" },
  "input-zoom": {
    component: InputZoom,
    layout: "switch",
    phoneHint:
      "Tap the icon to toggle between 13px and 16px, then tap the field.",
  },
  "leave-a-note": {
    component: LeaveANote,
    layout: "plain",
    phoneHint:
      "Tap anything that looks off and say what you'd change. Your agent gets the rest.",
  },
};

/** The registry's components, as notionic's `demos` takes them. */
export const demos: Demos = Object.fromEntries(
  Object.entries(registry).map(([name, { component }]) => [name, component]),
);

export const demoLayout = (name: string): DemoLayout =>
  registry[name]?.layout ?? "plain";

export const demoPhoneHint = (name: string) => registry[name]?.phoneHint;
