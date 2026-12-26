import { RichText, type DemoFrameProps } from "notionic";
import { demoLayout } from "./demos";
import { DemoStage, type DemoLayout } from "./demos/demo-stage";

/**
 * The frame around an article's demo: its stage, in the layout it's registered
 * with, and the embed's caption styled as `NotionImage`'s. It stays a Server
 * Component because notionic's `context` holds functions, which can't be sent
 * to the client.
 */
export function NotionDemo({
  name,
  caption,
  height,
  context,
  children,
  layout = demoLayout(name),
}: DemoFrameProps & { layout?: DemoLayout }) {
  return (
    <figure>
      <DemoStage layout={layout} height={height}>
        {children}
      </DemoStage>
      {caption.length > 0 && (
        <figcaption className="mt-2 text-[13px] leading-5 text-subtle-foreground">
          <RichText text={caption} context={context} />
        </figcaption>
      )}
    </figure>
  );
}
