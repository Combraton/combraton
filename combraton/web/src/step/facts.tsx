import type { StepView } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";

import { saysOnlyTheState } from "../drawing/cards.ts";
import { StateWord, type StateLook } from "../parts/state-word.tsx";
import { duration } from "./times.ts";

/**
 * The state of a step, with who did it, how long it took, what it cost, its result and warning.
 * `takenFrom` says where a result came from that did not come from this run.
 */
export function Facts({
  view,
  who,
  state,
  takenFrom,
}: {
  readonly view: StepView;
  /** The agent's name, or `null` for a command and a question. */
  readonly who: string | null;
  readonly state: StateLook;
  readonly takenFrom: string | null;
}) {
  const { startedAt, endedAt, cost, round, line, warning } = view;
  const took = startedAt && endedAt ? duration(Date.parse(endedAt) - Date.parse(startedAt)) : null;
  const more = [
    who,
    round > 1 ? `round ${round}` : null,
    took,
    cost === null ? null : `$${cost.toFixed(2)}`,
  ]
    .filter((word) => word !== null)
    .join(", ");
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex flex-wrap items-center gap-2">
        <StateWord {...state} />
        <span className="text-xs text-muted-foreground">{more}</span>
      </p>
      {line === "" || saysOnlyTheState(view) ? null : <p className="text-sm">{line}</p>}
      {takenFrom === null ? null : (
        <p className="text-xs text-muted-foreground">
          Taken over from {takenFrom}. It did not run here.
        </p>
      )}
      {warning === null ? null : (
        <p className="flex gap-2 rounded-lg border border-warning/48 bg-warning/8 px-2 py-1.5 text-sm">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          {warning}
        </p>
      )}
    </div>
  );
}
