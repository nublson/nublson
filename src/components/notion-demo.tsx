import { cn } from "@/lib/utils";
import { RichText, type DemoFrameProps } from "notionic";
import { demoLayout, demoPhoneHint } from "./demos";
import { DemoStage, type DemoLayout } from "./demos/demo-stage";

/**
 * The frame around an article's demo: its stage, in the layout it's registered
 * with, and the embed's caption styled as `NotionImage`'s, or the demo's own hint
 * in its place on phones. It stays a Server Component because notionic's
 * `context` holds functions, which can't be sent to the client.
 */
export function NotionDemo({
  name,
  caption,
  height,
  context,
  children,
  layout = demoLayout(name),
}: DemoFrameProps & { layout?: DemoLayout }) {
  const phoneHint = demoPhoneHint(name);
  return (
    <figure>
      <DemoStage layout={layout} height={height}>
        {children}
      </DemoStage>
      {(caption.length > 0 || phoneHint) && (
        <figcaption className="text-[13px] leading-5 text-subtle-foreground">
          {caption.length > 0 && (
            <p
              className={cn(
                "mt-2",
                phoneHint && "max-sm:[@media(hover:none)]:hidden",
              )}
            >
              <RichText text={caption} context={context} />
            </p>
          )}
          {phoneHint && (
            <p className="mt-2 hidden max-sm:[@media(hover:none)]:block">
              {phoneHint}
            </p>
          )}
        </figcaption>
      )}
    </figure>
  );
}
