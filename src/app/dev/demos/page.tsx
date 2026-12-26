import { demoLayout, demos } from "@/components/demos";
import type { DemoLayout } from "@/components/demos/demo-stage";
import { NotionDemo } from "@/components/notion-demo";
import { Typography } from "@/components/typography";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  NotionRenderer,
  type DemoFrameProps,
  type NotionBlock,
} from "notionic";
import { SampleDemo } from "./_sample-demo";

export const metadata: Metadata = {
  title: "Demos",
  robots: { index: false, follow: false },
};

/** Only the fields notionic reads from an embed block. */
const embed = (id: string, path: string, caption: string) =>
  ({
    id,
    type: "embed",
    has_children: false,
    embed: {
      url: `https://example.com/demos/${path}`,
      caption: [
        {
          type: "text",
          plain_text: caption,
          href: null,
          text: { content: caption, link: null },
          annotations: {
            bold: false,
            italic: false,
            strikethrough: false,
            underline: false,
            code: false,
            color: "default",
          },
        },
      ],
    },
  }) as unknown as NotionBlock;

const blocks = [
  ...Object.keys(demos).map((name) => embed(name, name, name)),
  embed("switch", "switch", "Switch: before and after, one at a time."),
  embed("pair", "pair", "Pair: wrong and right, side by side."),
  embed("plain", "plain", "Plain: a demo with nothing to compare."),
  embed("fixed", "plain?height=360", "Any layout can have a fixed height."),
];

/** The samples are named after the layout they show. */
const Frame = (props: DemoFrameProps) => (
  <NotionDemo
    {...props}
    layout={
      Object.hasOwn(demos, props.name)
        ? demoLayout(props.name)
        : (props.name as DemoLayout)
    }
  />
);

/** Development only: every demo, then every layout, rendered as an article renders it. */
export default function DevDemosPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <section className="article-layout">
      <Typography component="h1" variant="h1">
        Demos
      </Typography>
      <NotionRenderer
        blocks={blocks}
        components={{ demo: Frame }}
        demos={{ ...demos, switch: SampleDemo, pair: SampleDemo, plain: SampleDemo }}
        className="w-full"
      />
    </section>
  );
}
