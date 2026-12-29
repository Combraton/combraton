// The line under a panel that lies over its drawing. The bar of the run is covered there.
import type { RunView } from "@combraton/drawing/views";

import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { useLost } from "../parts/lost.ts";
import { RunWords, StopButton, workKey } from "./run-bar.tsx";
import { firstLine } from "./run-words.ts";

/** How the line at the bottom of a page looks. */
export const footLook =
  "flex max-h-[30dvh] shrink-0 items-center gap-x-3 gap-y-1.5 overflow-auto border-t bg-card py-1.5 ps-4.5 pe-3.5 text-[0.8125rem] outline-none";

/** What works or waits in a run, with the way to each step, and Stop, while a panel is open. */
export function RunFoot({
  run,
  onOpen,
}: {
  readonly run: RunView;
  /** Opens a step of this run, as a click on its card does. */
  readonly onOpen: (stepId: string) => void;
}) {
  const isLost = useLost() !== null;
  return (
    <section ref={keepKeyboard} tabIndex={-1} aria-label="This run" className={footLook}>
      <p className="min-w-0 flex-1 font-semibold wrap-anywhere">
        {isLost ? "Not connected. Last seen: " : null}
        <RunWords line={firstLine(run)} onOpen={onOpen} />
      </p>
      <StopButton key={workKey(run)} run={run} />
    </section>
  );
}
