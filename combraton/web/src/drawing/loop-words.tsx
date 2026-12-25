import type { Loop, Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { MinusIcon, PlusIcon } from "lucide-react";

import { Button } from "../parts/button.tsx";
import type { Layout } from "./places.ts";
import { loopNow, loopWords } from "./words.ts";

/** How often a loop may go back at most. The drawing counts the first round too. */
const mostBacks = 5;

// Fewer or more rounds, right where the loop is drawn.
function Rounds({
  name,
  max,
  onMax,
}: {
  readonly name: string;
  readonly max: number;
  readonly onMax: (max: number) => void;
}) {
  return (
    <span className="flex items-center gap-1.5 text-foreground">
      <Button
        size="tiny"
        aria-label={`Fewer rounds for ${name}`}
        aria-disabled={max <= 1}
        onClick={() => max > 1 && onMax(max - 1)}
      >
        <MinusIcon aria-hidden />
      </Button>
      <span aria-live="polite">max {max + 1}</span>
      <Button
        size="tiny"
        aria-label={`More rounds for ${name}`}
        aria-disabled={max >= mostBacks}
        onClick={() => max < mostBacks && onMax(max + 1)}
      >
        <PlusIcon aria-hidden />
      </Button>
    </span>
  );
}

/** The words beside each loop: what sends the work back, and how often, or which round it is. */
export function LoopWords({
  layout,
  workflow,
  run,
  onMax,
}: {
  readonly layout: Layout;
  readonly workflow: Workflow;
  readonly run: RunView | null;
  /** Changes how often a loop goes back at most. `null` where the drawing cannot be changed. */
  readonly onMax: ((loop: Loop, max: number) => void) | null;
}) {
  return (
    <ul aria-label="Loops">
      {layout.loops.map(({ loop, side, words: { x, y } }) => {
        const from = workflow.steps.find((step) => step.id === loop.from);
        const { title, when, why, round, gone } = loopWords(from, loop, loopNow(run, loop));
        const name = from?.name ?? "";
        return (
          <li
            key={`${loop.from} ${loop.backTo}`}
            style={{ left: x, top: y }}
            className={`absolute flex -translate-y-1/2 flex-col gap-[3px] rounded-lg bg-ground px-2 py-1 text-[0.8125rem] leading-[1.35] whitespace-nowrap text-muted-foreground ${side === "left" ? "-translate-x-full items-end" : ""}`}
          >
            <span className="font-bold text-loop">{title}</span>
            <span className="sr-only">
              {name}. {why}
            </span>
            {onMax && run === null ? (
              <Rounds name={name} max={loop.max} onMax={(max) => onMax(loop, max)} />
            ) : (
              <span className={gone ? "font-semibold text-foreground" : ""}>{round}</span>
            )}
            <span aria-hidden className="text-xs">
              {when}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
