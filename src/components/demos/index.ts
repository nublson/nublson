import type { Demos } from "notionic";
import type { DemoLayout } from "./demo-stage";

interface DemoEntry {
  component: Demos[string];
  layout: DemoLayout;
}

/**
 * Every demo articles can use, by name. In Notion, an embed of a URL ending in
 * `/demos/<name>` renders the demo there, with the embed's caption below it.
 * Any post can use any demo, more than once, so a demo must not use fixed ids.
 */
const registry: Record<string, DemoEntry> = {};

/** The registry's components, as notionic's `demos` takes them. */
export const demos: Demos = Object.fromEntries(
  Object.entries(registry).map(([name, { component }]) => [name, component]),
);

export const demoLayout = (name: string): DemoLayout =>
  registry[name]?.layout ?? "plain";
