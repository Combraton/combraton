// The one place where keys are taken out of the drawing and the goal of a work that has run. The server
// leaves them whole, because its agents work from them.
import { keyShapesHidden, keysHidden, type Step, type Workflow } from "@combraton/drawing";
import type { BranchedFrom, RunView, WorkView } from "@combraton/drawing/views";
import { createContext, use } from "react";

// The command of a check stays whole, because the person has to see what runs.
function stepWithoutKeys(step: Step): Step {
  const name = keysHidden(step.name);
  if (step.kind === "check") return { ...step, name };
  if (step.kind === "question") {
    const answers = step.answers.map((one) => ({ ...one, say: keyShapesHidden(one.say) }));
    return { ...step, name, question: keyShapesHidden(step.question), answers };
  }
  return { ...step, name, brief: keysHidden(step.brief), gives: keysHidden(step.gives) };
}

const drawingWithoutKeys = (workflow: Workflow): Workflow => ({
  ...workflow,
  name: keysHidden(workflow.name),
  summary: keysHidden(workflow.summary),
  useWhen: keysHidden(workflow.useWhen),
  steps: workflow.steps.map(stepWithoutKeys),
});

const branchedWithoutKeys = (from: BranchedFrom): BranchedFrom => ({
  ...from,
  note: keysHidden(from.note),
  ...(from.changes && {
    changes: from.changes.map((change) =>
      change.text === null ? change : { ...change, text: keysHidden(change.text) },
    ),
  }),
});

const runWithoutKeys = (run: RunView): RunView => ({
  ...run,
  workflow: drawingWithoutKeys(run.workflow),
  branchedFrom: run.branchedFrom && branchedWithoutKeys(run.branchedFrom),
  ...(run.goal !== undefined && { goal: keysHidden(run.goal) }),
});

/** The work as the server sent it, over the page that shows it without keys. */
export const SavedWorkContext = createContext<WorkView | null>(null);

/** The same work with every word that is saved. For what is sent back to the server, never to show. */
export function useSavedWork(work: WorkView): WorkView {
  const saved = use(SavedWorkContext);
  return saved?.workId === work.workId ? saved : work;
}

/** The work as its page shows it. A draft stays as it is, because the person edits it there. */
export const workWithoutKeys = (work: WorkView): WorkView =>
  work.runs.length === 0
    ? work
    : {
        ...work,
        goal: keysHidden(work.goal),
        workflow: work.workflow && drawingWithoutKeys(work.workflow),
        runs: work.runs.map(runWithoutKeys),
      };
