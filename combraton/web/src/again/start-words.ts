// What each way to start again does, in sentences that hold for this work and this run.
import { capital, describeChanges, fillBlanks, listed, type Step } from "@combraton/drawing";
import type { RunView, StartPlace, WorkView } from "@combraton/drawing/views";

import { stepOrder } from "../drawing/places.ts";
import { stepName } from "../work/reading.ts";

/** A step where a new run can start. */
export type CanStart = Extract<StartPlace, { canStart: true }>;

/** The run of this work that is not over. While there is one, no other can begin. */
export const openRunOf = ({ runs }: Pick<WorkView, "runs">): RunView | undefined =>
  runs.find(({ endedAt }) => endedAt === null);

/** The step that is the person's own chat. Every run takes it over. `null` where there is none. */
export const chatStepOf = ({ startedFromChat }: Pick<WorkView, "startedFromChat">): string | null =>
  startedFromChat?.stepId ?? null;

// Whether another run would do the same as this one. A run shows the step of a chat in its own way,
// so nothing is said there.
const isSame = (work: WorkView, run: RunView): boolean =>
  work.workflow !== null &&
  chatStepOf(work) === null &&
  run.goal === undefined &&
  describeChanges(run.workflow, fillBlanks(work.workflow, work.values)).length === 0;

/** What "Run it again" does. */
export function runAgainWords(work: WorkView, run: RunView): string {
  const what = isSame(work, run)
    ? "The same drawing and goal"
    : "The drawing and the goal as they are now";
  const chat = chatStepOf(work);
  return chat === null
    ? `${what}, from the first step. Nothing is taken over.`
    : `${what}. Only your chat, “${stepName(run.workflow, chat)}”, is taken over.`;
}

/** What "Copy with a new goal" does, beside the run it can be compared with, if there is one. */
export function copyWords(work: WorkView, run: RunView | null): string {
  const steps =
    run && isSame(work, run) ? "the same steps" : "the steps of the drawing as it is now";
  const answers = Object.keys(work.values).length > 0 ? " and your answers" : "";
  return `A new draft with ${steps}${answers}. You read it first. No result is taken over.`;
}

/** What starting from any step but the first one means. */
export const fromStepWords =
  "A new run. The steps before it keep their results and do not run again.";

/** "step 3", "steps 1 to 5" or "steps 1, 2 and 4", by the numbers that the page gives the steps. */
export function stepsWords({ workflow }: RunView, stepIds: readonly string[]): string {
  const order = stepOrder(workflow);
  const numbers = stepIds.map((id) => order.indexOf(id) + 1).toSorted((one, other) => one - other);
  const [first, last] = [numbers[0], numbers.at(-1)];
  if (first === undefined || last === undefined) return "no step";
  if (numbers.length === 1) return `step ${first}`;
  const isRow = numbers.length > 2 && last - first === numbers.length - 1;
  return `steps ${isRow ? `${first} to ${last}` : listed(numbers.map(String))}`;
}

const failedWords: Readonly<Record<Step["kind"], string>> = {
  agent: "What the agent did in it",
  review: "The failed review",
  check: "The failed check",
  question: "Your answer to it",
};

/** What a run from the step that failed takes over from the old run, and what it leaves there. */
export function takenWords(run: RunView, { stepId, kept, again }: CanStart) {
  const step = run.workflow.steps.find(({ id }) => id === stepId);
  const began = run.steps.filter((one) => again.includes(one.stepId) && one.state !== "waiting");
  const ids = began.map((one) => one.stepId);
  return {
    title: `Start from ${stepsWords(run, [stepId])}, “${stepName(run.workflow, stepId)}”`,
    taken: `The results of ${stepsWords(run, kept)}`,
    notTaken:
      ids.length > 1
        ? capital(`what ${stepsWords(run, ids)} did`)
        : failedWords[step?.kind ?? "agent"],
  };
}

/**
 * What comes after the check that failed when it fails again: the way back in the drawing of now, or
 * that it checks the same once more. `null` for any other step, and where its command is another one.
 */
export function failsAgainWords(work: WorkView, run: RunView, stepId: string): string | null {
  const now = work.workflow && fillBlanks(work.workflow, work.values);
  const step = now?.steps.find(({ id }) => id === stepId);
  if (step?.kind !== "check") return null;
  const back = now?.loops.find(({ from }) => from === stepId)?.backTo;
  if (back !== undefined) return `If it fails again, it goes back to “${stepName(now, back)}”.`;
  const old = run.workflow.steps.find(({ id }) => id === stepId);
  return old?.kind === "check" && old.command === step.command
    ? "The files and the command are the same as then, so it may fail again."
    : null;
}

/** Why no new run can start from any step of this run, or `null` when one can. */
export function whyNoPlace(run: RunView, places: readonly StartPlace[]): string | null {
  const last = places.at(-1);
  if (!last || last.canStart || places.some(({ canStart }) => canStart)) return null;
  const { stepId, why } = last;
  return places.length === 1
    ? "This run has one step, so there is no other one to start from."
    : `No step of this run can be the start. “${stepName(run.workflow, stepId)}”: ${why}`;
}
