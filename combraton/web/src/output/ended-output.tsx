import type { StepDetails } from "@combraton/drawing/views";
import { type RefObject, useEffect, useRef, useState } from "react";

import { Button } from "../parts/button.tsx";
import { scrollIntoSight } from "../parts/into-sight.ts";
import { shownOutput } from "./output-lines.ts";
import { OutputBox, OutputHead, OutputLines } from "./what-it-prints.tsx";

// Whether the failing line is in the box and out of sight there, because the person scrolled away.
function useIsAway(
  box: RefObject<HTMLElement | null>,
  line: RefObject<HTMLElement | null>,
  key: string,
): boolean {
  const [away, setAway] = useState("");
  useEffect(() => {
    if (!box.current || !line.current) return undefined;
    const sight = new IntersectionObserver(
      ([seen]) => setAway(seen?.isIntersecting === false ? key : ""),
      { root: box.current },
    );
    sight.observe(line.current);
    return () => sight.disconnect();
  }, [box, line, key]);
  return away === key;
}

function goTo(line: HTMLElement | null) {
  line?.focus({ preventScroll: true });
  scrollIntoSight(line, { block: "center" });
}

/** What a command has printed: the end of it, with the failing line in sight, or all that was saved. */
export function EndedOutput({
  command,
  takeFocus,
}: {
  readonly command: NonNullable<StepDetails["command"]>;
  /** The keyboard was in the lines that stood here while the command worked. */
  readonly takeFocus: boolean;
}) {
  const [seen, setSeen] = useState<"end" | "all" | "failing">("end");
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const shown = shownOutput(command, seen !== "end");
  const isAway = useIsAway(box, line, `${seen} ${shown.failingAt}`);
  useEffect(() => {
    // The button that was pressed is gone, and the keyboard goes to the lines.
    if (seen === "all" || (seen === "end" && takeFocus))
      box.current?.focus({ preventScroll: true });
    if (seen === "failing") goTo(line.current);
  }, [seen, takeFocus]);
  return (
    <>
      <OutputHead words={shown.words} copied={shown.lines.join("\n")}>
        {shown.failsAbove || isAway ? (
          <Button
            size="small"
            onClick={() => (shown.failsAbove ? setSeen("failing") : goTo(line.current))}
          >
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
