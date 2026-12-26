"use client";

import { useDemoVersion } from "@/components/demos/demo-stage";
import { useState } from "react";

/** Stands in for a real demo: shows the version, and state that outlives it. */
export function SampleDemo() {
  const version = useDemoVersion();
  const [count, setCount] = useState(0);

  return (
    <button
      type="button"
      onClick={() => setCount(count + 1)}
      className="cursor-pointer text-sm text-foreground"
    >
      Showing {version}, pressed {count} times
    </button>
  );
}
