// The two paths step by step: what they share once, and after that one row per step.
import type { Step } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { useId } from "react";

import { saysOnlyTheState } from "../drawing/cards.ts";
import type { WorkPlace } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { StateWord, stepLook } from "../parts/state-word.tsx";
import { pathNames } from "../receipt/words.ts";
import { PathTable, Row } from "./table.tsx";

type OnPlace = (place: Partial<WorkPlace>) => void;

function StepCell({
  run,
  step,
  onPlace,
}: {
  readonly run: RunView;
  readonly step: Step;
  readonly onPlace: OnPlace;
}) {
  const view = run.steps.find((one) => one.stepId === step.id);
  if (!view) return <p className="text-muted-foreground">This path has no such step.</p>;
  const facts = [
    "agent" in step ? agentNames[step.agent] : null,
    view.round > 1 ? `round ${view.round}` : null,
  ].filter((word) => word !== null);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="flex flex-wrap items-center gap-2">
        <StateWord {...stepLook(view)} />
        <span className="text-xs text-muted-foreground">{facts.join(", ")}</span>
      </span>
      {view.line === "" || saysOnlyTheState(view) ? null : <span>{view.line}</span>}
      {view.warning === null ? null : (
        <span className="text-warning-foreground">{view.warning}</span>
      )}
      {view.state === "waiting" ? null : (
        <Button
          look="quiet"
          size="small"
          className="-ml-2.5"
          onClick={() => onPlace({ runId: run.runId, stepId: step.id })}
        >
          Open
          <span className="sr-only">
            : {step.name}, {run.path} path
          </span>
        </Button>
      )}
    </div>
  );
}

const sharedName = ({ name, kind }: Step) =>
  kind === "check" ? `${name} (its command ran on the first path only)` : name;

/** The steps of both paths. A step that the second path took over is named once. */
export function PathSteps({
  runs,
  onPlace,
}: {
  readonly runs: readonly [RunView, RunView];
  readonly onPlace: OnPlace;
}) {
  const [first, second] = runs;
  const id = useId();
  const takenOver = new Set(second.steps.flatMap(({ stepId, reused }) => (reused ? [stepId] : [])));
  const shared = second.workflow.steps.filter((step) => takenOver.has(step.id));
  const after = second.workflow.steps.filter((step) => !takenOver.has(step.id));
  const firstStep = (step: Step) => first.workflow.steps.find((one) => one.id === step.id) ?? step;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="text-base font-semibold">
        Step by step
      </h3>
      {shared.length === 0 ? null : (
        <p className="text-sm">
          <span className="font-medium">Both share:</span> {shared.map(sharedName).join(", ")}.
        </p>
      )}
      <PathTable
        caption="The steps after the point where the paths part"
        first={<span className="text-sm font-semibold">{pathNames.first}</span>}
        second={<span className="text-sm font-semibold">{pathNames.second}</span>}
      >
        {after.map((step) => (
          <Row
            key={step.id}
            title={step.name}
            first={<StepCell run={first} step={firstStep(step)} onPlace={onPlace} />}
            second={<StepCell run={second} step={step} onPlace={onPlace} />}
          />
        ))}
      </PathTable>
    </section>
  );
}
