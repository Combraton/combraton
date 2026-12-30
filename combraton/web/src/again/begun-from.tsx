// A run that began from a step of an older one: what the line over its drawing says, and why such a step
// cannot be done again here.
import type { RunView } from "@combraton/drawing/views";
import { GitBranchIcon } from "lucide-react";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { capital } from "../receipt/words.ts";
import { PanelRow } from "../step/panel-row.tsx";
import { listedRun, useAllRuns } from "./all-runs.ts";
import { stepsWords } from "./start-words.ts";

type OnPlace = (place: Partial<WorkPlace>) => void;

const linkLook =
  "shrink-0 cursor-pointer rounded-sm font-semibold text-soft underline decoration-line-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** "Run 5 began from step 4. Steps 1 to 3 are taken over from run 4." and the way to that run. */
export function BegunLine({
  run,
  begun,
  chatStepId,
  onPlace,
}: {
  readonly run: RunView;
  readonly begun: NonNullable<RunView["begunFrom"]>;
  /** The step that is the person's own chat. It is from no run. */
  readonly chatStepId: string | null;
  readonly onPlace: OnPlace;
}) {
  const number = listedRun(useAllRuns().list, run.runId)?.number;
  // A step that the work was sent back to since has run here too.
  const taken = run.steps.filter(({ stepId, reused }) => reused && stepId !== chatStepId);
  const ids = taken.map(({ stepId }) => stepId);
  const name = number === undefined ? "This run" : `Run ${number}`;
  return (
    <>
      <p className="min-w-0 wrap-anywhere">
        <strong className="me-2 font-semibold text-foreground">
          {name} began from {stepsWords(run, [begun.stepId])}.
        </strong>
        {ids.length === 0 ? null : (
          <span>
            {capital(stepsWords(run, ids))} {ids.length === 1 ? "is" : "are"} taken over from run{" "}
            {begun.number}.
          </span>
        )}
      </p>
      <button type="button" onClick={() => onPlace({ runId: begun.runId })} className={linkLook}>
        Open run {begun.number}
      </button>
    </>
  );
}

/** Why a step that an older run did is not done again in this one, and the way to where it can be. */
export function DoneInOlder({
  begun,
  stepId,
  onPlace,
}: {
  readonly begun: NonNullable<RunView["begunFrom"]>;
  readonly stepId: string;
  readonly onPlace: OnPlace;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-muted-foreground">
      <p className="min-w-0 flex-[1_1_14rem]">
        This run took this step over from run {begun.number}, so it cannot be done again here. Start
        a new run from it there.
      </p>
      <Button size="small" onClick={() => onPlace({ runId: begun.runId, stepId })}>
        Open it in run {begun.number}
      </Button>
    </div>
  );
}

/** The row of a step in an old run. No new path can leave that, but a new run can go on from it. */
export function FromOldRun({
  runId,
  stepId,
  onPlace,
  ...beside
}: Pick<Parameters<typeof PanelRow>[0], "parts" | "buttons"> & {
  readonly runId: string;
  readonly stepId: string;
  readonly onPlace: OnPlace;
}) {
  return (
    <PanelRow
      {...beside}
      ways={
        <Button size="small" onClick={() => onPlace({ page: "from", runId, stepId })}>
          <GitBranchIcon aria-hidden />
          Start from this step
        </Button>
      }
    >
      <p className="text-muted-foreground">
        This is an old run, so what goes on from it is a new run.
      </p>
    </PanelRow>
  );
}
