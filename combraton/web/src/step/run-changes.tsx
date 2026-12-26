// What a run has changed so far, for the person who is asked about it.
import type { RunView, StepView } from "@combraton/drawing/views";

import { Changes, useStepDetails, Waiting } from "./details.tsx";
import { Part } from "./step-plan.tsx";

interface Changer {
  readonly name: string;
  readonly view: StepView;
}

/** The steps of a run that may change files and have done their work. */
export function changersOf({ workflow, steps }: RunView): readonly Changer[] {
  return workflow.steps.flatMap((step) => {
    const view = steps.find((one) => one.stepId === step.id);
    const mayChange = step.kind === "agent" && step.files === "changes";
    const isOver = view?.state === "done" || view?.state === "failed";
    return mayChange && view && isOver ? [{ name: step.name, view }] : [];
  });
}

function StepChanges({ runId, name, view }: Changer & { readonly runId: string }) {
  const answered = useStepDetails(runId, view.stepId, `${view.round} ${view.state}`, null);
  return (
    <Part title={`What “${name}” changed`}>
      {answered.value === null ? (
        <Waiting answered={answered} />
      ) : (
        <Changes files={answered.value.changedFiles} />
      )}
    </Part>
  );
}

/** Each step that may change files, with the files it changed and their differences. */
export function RunChanges({ run }: { readonly run: RunView }) {
  return changersOf(run).map((changer) => (
    <StepChanges key={changer.view.stepId} runId={run.runId} {...changer} />
  ));
}
