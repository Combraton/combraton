// Where the question of a paused run stands, and what the bar says of it.
import { goingOn, keysHidden, showSentence, stoppedHalfway } from "@combraton/drawing";
import type { Pause, RunView } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";

/** The step at which the run stands still, or `null` where the pause is of the whole run. */
export const pausedStep = ({ pause, workflow }: RunView) =>
  workflow.steps.find(({ id }) => id === pause?.stepId) ?? null;

/**
 * Another pause than the one before, which starts afresh: no old note, and buttons that work. An
 * update of the run alone leaves it the same. After another try the step has other times.
 */
export function pauseKey(run: RunView, { why, stepId, text, output }: Pause): string {
  const step = run.steps.find((one) => one.stepId === stepId);
  return JSON.stringify([why, stepId, text, output, step?.round, step?.startedAt, step?.endedAt]);
}

/** The place in which the person decides: the panel of the step, or that of the whole workflow. */
export function pausePlace(run: RunView): Partial<WorkPlace> {
  const step = pausedStep(run);
  // Every run has a plan, so this tab opens the panel also where it is hidden.
  return step === null
    ? { runId: run.runId, whole: "plan" }
    : { runId: run.runId, stepId: step.id };
}

/** The `id` of the question of a paused run, so that the bar can lead to it where it is open already. */
export const questionId = ({ runId }: RunView) => `decide-${runId}`;

/** What the bar says of a pause: the words about its step, and the server's sentence under them. */
export function pausedWords(run: RunView, pause: Pause) {
  const step = pausedStep(run);
  const says = showSentence(keysHidden(pause.text));
  if (step === null) return { words: "Paused", link: null, says };
  const name = `“${showSentence(step.name)}”`;
  const { unproved } = goingOn(run.workflow.steps, pause);
  if (unproved === null || stoppedHalfway(pause.why))
    return { words: "Paused at", link: name, says };
  // The server's sentence says the same once more, with how often it was tried. The panel has that.
  const link = `${name} ${unproved === "check" ? "failed" : "still wants changes"}.`;
  return { words: "Paused.", link, says: null };
}
