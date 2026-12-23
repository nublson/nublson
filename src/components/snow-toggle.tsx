"use client";

import { setSnow, useHolidaySeason, useSnowOn } from "@/lib/snow/preference";
import { cn } from "@/lib/utils";
import { Snowflake } from "lucide-react";
import { Button } from "./ui/button";

/** Lets visitors stop the snow. Only there while the snow is in season. */
export function SnowToggle() {
  const inSeason = useHolidaySeason();
  const on = useSnowOn();

  if (!inSeason) return null;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn(
        // 44px tall to the touch, without growing the header.
        "relative cursor-pointer after:absolute after:-inset-x-0.5 after:-inset-y-1.5 hover:text-foreground",
        on ? "text-foreground" : "text-subtle-foreground",
      )}
      onClick={() => setSnow(!on)}
      aria-pressed={on}
      aria-label="Snow"
    >
      <Snowflake className="size-[15px]" aria-hidden />
    </Button>
  );
}
