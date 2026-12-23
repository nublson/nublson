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
        "cursor-pointer hover:text-foreground",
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
