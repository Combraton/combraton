import type { Step } from "@combraton/drawing";
import type { StepView } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";

import { saysOnlyTheState } from "../drawing/cards.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { StateWord, stepLook } from "../parts/state-word.tsx";

/** "12s", "3m", "3m 5s" or "1h 4m". */
function duration(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return seconds % 60 === 0 ? `${minutes}m` : `${minutes}m ${seconds % 60}s`;
}

/** The state of a step, with who did it, how long it took, what it cost, its result and warning. */
export function Facts({
  view,
  step,
}: {
  readonly view: StepView;
  readonly step: Step | undefined;
}) {
  const { startedAt, endedAt, cost, round, line, warning } = view;
  const took = startedAt && endedAt ? duration(Date.parse(endedAt) - Date.parse(startedAt)) : null;
  const more = [
    step && "agent" in step ? agentNames[step.agent] : null,
    round > 1 ? `round ${round}` : null,
    took,
    cost === null ? null : `$${cost.toFixed(2)}`,
  ]
    .filter((word) => word !== null)
    .join(", ");
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex flex-wrap items-center gap-2">
        <StateWord {...stepLook(view)} />
        <span className="text-xs text-muted-foreground">{more}</span>
      </p>
      {line === "" || saysOnlyTheState(view) ? null : <p className="text-sm">{line}</p>}
      {warning === null ? null : (
        <p className="flex gap-2 rounded-lg border border-warning/48 bg-warning/8 px-2 py-1.5 text-sm">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          {warning}
        </p>
      )}
    </div>
  );
}
