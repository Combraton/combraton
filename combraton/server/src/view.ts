import type { Workflow } from "@combraton/drawing";
import type { LoopView, Pause, RunState, RunView, StepView } from "@combraton/drawing/views";
import type { NumberedRunEvent } from "@combraton/runner";

import { happen } from "./happen.ts";
import { newProgress, type Progress } from "./progress.ts";
import { type Proof, proofOf } from "./proof.ts";
import type { RunRecord } from "./records.ts";
import { nowSentence, waitingLine, workingLine } from "./words.ts";

/** What of a saved run its view is made from. */
export type RunFacts = Pick<
  RunRecord,
  | "runId"
  | "workId"
  | "path"
  | "branchedFrom"
  | "plan"
  | "folder"
  | "trouble"
  | "startedAt"
  | "endedAt"
  | "mergedAt"
>;

// Nothing can be done again when no step was at work, and a lost folder has nothing to go on in.
const actionsFor = ({ why, stepId }: Pick<Pause, "why" | "stepId">): Pause["actions"] => {
  if (why === "folderMissing") return ["end"];
  return stepId === null ? ["continue", "end"] : ["continue", "redo", "end"];
};

// A review is an opinion, so its card says whether a command checked what it looked at.
function finishReviews(
  { approved, steps }: Progress,
  events: readonly NumberedRunEvent[],
  { last, changedBefore }: Proof,
) {
  for (const [stepId, result] of approved) {
    const step = steps.get(stepId);
    if (step?.state !== "done") continue;
    const end = events.findLast(
      ({ event }) => event.type === "stepEnded" && event.stepId === stepId,
    );
    const isProved = last > changedBefore(end?.number ?? 0);
    const words = /^approved/i.test(result) ? result : `Approved: ${result}`;
    steps.set(stepId, { ...step, line: isProved ? words : "Approved, no command checked it" });
  }
}

const stepsOf = (progress: Progress): readonly StepView[] =>
  progress.workflow.steps.flatMap((step) => {
    const view = progress.steps.get(step.id);
    if (!view) return [];
    if (view.line !== "") return [view];
    if (view.state === "waiting") return [{ ...view, line: waitingLine(progress, step) }];
    if (view.state === "working") return [{ ...view, line: workingLine(step, view) }];
    return [{ ...view, line: "Finished without a word about it" }];
  });

const loopsOf = ({ timesBack }: Progress): readonly LoopView[] =>
  [...timesBack].map(([{ from, backTo, max }, times]) => ({
    from,
    backTo,
    round: Math.min(times, max) + 1,
    rounds: max + 1,
  }));

const stateOf = ({ state, pause, requests }: Progress): RunState => {
  if (state !== "running") return state;
  if (pause) return "paused";
  return requests.length > 0 ? "needsYou" : "running";
};

/** Reads all events of a run in their order. Reading them again gives the same. */
function progressOf(
  run: Pick<RunRecord, "plan">,
  events: readonly NumberedRunEvent[],
): { readonly progress: Progress; readonly proof: Proof } {
  const progress = newProgress(run.plan.workflow, run.plan.reused);
  for (const event of events) happen(progress, event);
  const proof = proofOf(run, events, progress.steps.values());
  finishReviews(progress, events, proof);
  return { progress, proof };
}

/** What the page shows of a run: made only from what was saved and what happened. */
export function runView(run: RunFacts, events: readonly NumberedRunEvent[]): RunView {
  const { progress, proof } = progressOf(run, events);
  // A run that the runner never had, or lost, is ended by the server.
  if (run.endedAt !== null && progress.state === "running") {
    happen(progress, { number: 0, at: run.endedAt, event: { type: "ended" } });
  }
  if (run.trouble && progress.state === "running") {
    progress.pause = { stepId: null, exitCode: null, ...run.trouble };
  }
  const isPreparing = progress.state === "running" && run.folder === null && !progress.pause;
  const workflow: Workflow = progress.workflow;
  return {
    runId: run.runId,
    workId: run.workId,
    path: run.path,
    branchedFrom: run.branchedFrom,
    workflow,
    state: stateOf(progress),
    now: isPreparing
      ? "Getting a separate folder ready for this run."
      : nowSentence(progress, proof),
    steps: stepsOf(progress),
    loops: loopsOf(progress),
    requests: progress.requests,
    pause: progress.pause && { ...progress.pause, actions: actionsFor(progress.pause) },
    startedAt: run.startedAt,
    endedAt: progress.endedAt,
    mergedAt: run.mergedAt,
  };
}
