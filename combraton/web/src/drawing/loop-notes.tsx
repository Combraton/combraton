import type { Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";

import { loopWords } from "./words.ts";

/** The words of the loops that start at the cards of one row. */
export function LoopNotes({
  workflow,
  run,
  ids,
}: {
  readonly workflow: Workflow;
  readonly run: RunView | null;
  readonly ids: readonly string[];
}) {
  return (
    <ul className="flex flex-col gap-2 text-right text-xs leading-4 @xl:ps-10 @xl:text-left">
      {workflow.loops
        .filter((loop) => ids.includes(loop.from))
        .map((loop) => {
          const from = workflow.steps.find((step) => step.id === loop.from);
          const now = run?.loops.find(
            (one) => one.from === loop.from && one.backTo === loop.backTo,
          );
          const { why, round, gone } = loopWords(from, loop, now);
          return (
            <li key={loop.backTo} className="text-muted-foreground">
              {why}
              <span className={gone ? "block font-semibold text-foreground" : "block"}>
                {round}
              </span>
            </li>
          );
        })}
    </ul>
  );
}
