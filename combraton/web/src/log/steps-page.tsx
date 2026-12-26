import type { RunView, WorkView } from "@combraton/drawing/views";
import { type ReactNode, useState } from "react";

import type { WorkPlace } from "../host.ts";
import { Choice } from "../parts/choice.tsx";
import { AllSteps } from "../step/all-steps.tsx";
import { RunLogView } from "./run-log.tsx";
import { StepRow } from "./step-row.tsx";

const views = [
  { value: "log", label: "Log" },
  { value: "times", label: "Times" },
] as const;

/** What all steps of a run did: as one log, or as bars beside each other in time. */
export function StepsPage({
  work,
  run,
  openStepId,
  onPlace,
  above,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  /** The step whose panel is open beside the bars. */
  readonly openStepId: string | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly above: ReactNode;
}) {
  const [view, setView] = useState<"log" | "times">(openStepId === null ? "log" : "times");
  return (
    // With large text on a small screen all of it scrolls, so that nothing is out of reach.
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <StepRow {...{ work, run, onPlace }} stepId={null}>
        <Choice label="How to show all steps" options={views} value={view} onChange={setView} />
      </StepRow>
      {view === "log" ? (
        <>
          {above}
          <RunLogView {...{ work, run, onPlace }} />
        </>
      ) : (
        <div className="min-h-64 flex-1 overflow-auto">
          {above}
          <AllSteps
            {...{ work, run, openStepId }}
            onOpen={(stepId) => onPlace({ page: "steps", runId: run.runId, stepId })}
          />
        </div>
      )}
    </div>
  );
}
