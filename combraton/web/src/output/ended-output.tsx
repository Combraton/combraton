import type { StepDetails } from "@combraton/drawing/views";
import { useEffect, useRef, useState } from "react";

import { Button } from "../parts/button.tsx";
import { shownOutput } from "./output-lines.ts";
import { OutputBox, OutputHead, OutputLines } from "./what-it-prints.tsx";

/** What a command has printed: the end of it, with the failing line in sight, or all that was saved. */
export function EndedOutput({
  command,
}: {
  readonly command: NonNullable<StepDetails["command"]>;
}) {
  const [seen, setSeen] = useState<"end" | "all" | "failing">("end");
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const shown = shownOutput(command, seen !== "end");
  useEffect(() => {
    if (seen === "end") return;
    // The button that was pressed is gone, and the keyboard goes to the lines.
    const to = seen === "failing" ? line.current : box.current;
    to?.focus({ preventScroll: true });
    if (seen === "failing") line.current?.scrollIntoView({ block: "center" });
  }, [seen]);
  return (
    <>
      <OutputHead words={shown.words} copied={shown.lines.join("\n")}>
        {shown.failsAbove ? (
          <Button size="small" onClick={() => setSeen("failing")}>
            Go to the failing line
          </Button>
        ) : null}
        {shown.hasMore ? (
          <Button look="quiet" size="small" onClick={() => setSeen("all")}>
            Show all
          </Button>
        ) : null}
      </OutputHead>
      <OutputBox ref={box}>
        {shown.lines.length === 0 ? (
          <p className="text-muted-foreground">Nothing was printed.</p>
        ) : (
          <OutputLines lines={shown.lines} failingAt={shown.failingAt} failingLine={line} />
        )}
      </OutputBox>
    </>
  );
}
