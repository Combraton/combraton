import type { Workflow } from "@combraton/drawing";
import type { LoopView, Pause, RunState, RunView, StepView } from "@combraton/drawing/views";
import type { NumberedRunEvent } from "@combraton/runner";

import { happen } from "./happen.ts";
import { viewWithoutKeys } from "./keys-in-view.ts";
import { permissionsOf, requestsOf } from "./permissions-view.ts";
import { planOf } from "./plan-changes.ts";
import { newProgress, noteAsking, type Progress } from "./progress.ts";
import { isAfter, type Proof, proofOf } from "./proof.ts";
import type { RunRecord, Seen } from "./records.ts";
import { withTaken } from "./run-past.ts";
import { takeOver } from "./taken-over.ts";
import { pathsHidden } from "./told-paths.ts";
import {
  afterLimit,
  approvedLine,
  nobodyKnows,
  nowSentence,
  waitingLine,
  workingLine,
} from "./words.ts";
import { noteWorked, stopCounting } from "./worked-time.ts";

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
  | "seen"
>;

// Nothing can be done again when no step was at work, and a lost folder has nothing to go on in. A note
// would make a message that is too long even longer.
const actionsFor = ({ why, stepId }: Pick<Pause, "why" | "stepId">): Pause["actions"] => {
  if (why === "folderMissing") return ["end"];
  const isOnlyAgain = stepId === null || why === "tooLong";
  return isOnlyAgain ? ["continue", "end"] : ["continue", "redo", "end"];
};

const lastEndOf = (events: readonly NumberedRunEvent[], stepId: string) =>
  events
    .flatMap(({ number, at, event }) =>
      event.type === "stepEnded" && event.stepId === stepId ? [{ number, at, end: event.end }] : [],
    )
    .at(-1);

// A review is an opinion, so its card says whether a command checked what it looked at.
function finishReviews(
  { approved, steps }: Progress,
  events: readonly NumberedRunEvent[],
  { last, changedBefore }: Proof,
) {
  for (const [stepId, result] of approved) {
    const step = steps.get(stepId);
    if (step?.state !== "done") continue;
    const { number = 0, end } = lastEndOf(events, stepId) ?? {};
    const isProved = last !== null && isAfter(last, changedBefore(number));
    steps.set(stepId, { ...step, line: approvedLine(result, { ...end, isProved }) });
  }
}

// What an agent left open stands on its card until its step is done anew.
function noteNotChecked({ steps }: Progress, events: readonly NumberedRunEvent[]) {
  for (const [stepId, step] of steps) {
    const { at, end } = lastEndOf(events, stepId) ?? {};
    const notChecked = end?.notChecked ?? [];
    const isOver = step.state === "done" || step.state === "failed";
    // A round that broke off has no end of its own, and the points of the one before are old.
    const isThisEnd = at === (step.endedAt ?? step.endedOnFirstPath);
    if (isOver && isThisEnd && notChecked.length > 0) steps.set(stepId, { ...step, notChecked });
  }
}

// These lines go on to Telegram and into a pull request, and no told path may. The result has them.
function hideToldPaths(progress: Progress, events: readonly NumberedRunEvent[]) {
  const hide = pathsHidden(events);
  if (hide === null) return;
  for (const [stepId, step] of progress.steps) {
    const { line, notChecked } = step;
    const open = notChecked && { notChecked: notChecked.map(hide) };
    progress.steps.set(stepId, { ...step, line: hide(line), ...open });
  }
  const { pause } = progress;
  if (!pause) return;
  const sides = pause.sides?.map((side) => ({ ...side, text: hide(side.text) }));
  progress.pause = { ...pause, text: hide(pause.text), ...(sides && { sides }) };
}

const notGreen = {
  older: "Passed before the last change.",
  changedFiles: "Passed, but it changed files itself.",
  unknown: "Passed, but nobody knows whether the files changed since.",
};

// Green means that the command passed on exactly the files that are there now.
function finishChecks({ steps }: Progress, { passed }: Proof) {
  for (const [stepId, { standing }] of passed) {
    const step = steps.get(stepId);
    if (!step?.proved || standing === "counts") continue;
    steps.set(stepId, { ...step, proved: false, line: notGreen[standing] });
  }
}

// The person expects an agent that goes on in a chat to know what was said there.
function warnAboutChats(
  { steps }: Progress,
  { plan, seen }: Pick<RunRecord, "plan" | "seen">,
  events: readonly NumberedRunEvent[],
) {
  for (const { stepId } of plan.continueChats) {
    const step = steps.get(stepId);
    // The last try of the first round. Later rounds go on in the chat that this one had.
    const start = events
      .map(({ event }) => event)
      .findLast(
        (event) =>
          event.type === "stepStarting" &&
          event.stepId === stepId &&
          !event.again &&
          event.round === 1,
      );
    if (!step || step.reused || start?.type !== "stepStarting") continue;
    const warning =
      start.chatId === null
        ? "The earlier chat is gone, so the agent knows only the results from before."
        : seen.chatAsText.includes(stepId)
          ? "The earlier chat could not be copied, so the agent got a text about it."
          : null;
    if (warning === null) continue;
    steps.set(stepId, { ...step, warning: [step.warning, warning].filter(Boolean).join(" ") });
  }
}

/** The line of a step that said nothing about what it did. */
export const withoutAWord = "Finished without a word about it";

// What it changed so far is known only from a question on, until none of the step is open any more.
function changedFilesOf(progress: Progress, { stepId, state, reused }: StepView, seen: Seen) {
  const since = progress.askingSince.get(stepId);
  const counted = seen.changedWhenAsked?.[stepId];
  if (since !== undefined && counted && counted.event >= since) return counted.changedFiles;
  const isOver = state === "done" || state === "failed" || state === "stopped";
  return isOver && !reused ? (progress.changedFiles.get(stepId) ?? 0) : 0;
}

const stepsOf = (progress: Progress, seen: Seen): readonly StepView[] =>
  progress.workflow.steps.flatMap((step) => {
    const found = progress.steps.get(step.id);
    if (!found) return [];
    const changedFiles = changedFilesOf(progress, found, seen);
    const view = changedFiles > 0 ? { ...found, changedFiles } : found;
    if (view.line !== "") return [view];
    if (view.state === "waiting") return [{ ...view, line: waitingLine(progress, step) }];
    if (view.state === "working") return [{ ...view, line: workingLine(step, view) }];
    return [{ ...view, line: withoutAWord }];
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
export function progressOf(
  run: Pick<RunRecord, "plan" | "seen">,
  events: readonly NumberedRunEvent[],
): { readonly progress: Progress; readonly proof: Proof } {
  const progress = newProgress(run.plan.workflow);
  takeOver(progress, run.plan);
  for (const event of events) {
    happen(progress, event);
    noteAsking(progress, event.number);
    noteWorked(progress, event);
  }
  const proof = proofOf(run, events, [...progress.steps.values()]);
  const all = withTaken(run, events);
  finishReviews(progress, all, proof);
  noteNotChecked(progress, all);
  finishChecks(progress, proof);
  warnAboutChats(progress, run, events);
  return { progress, proof };
}

/** Where a second path began. What the person changed for it is kept once, with its plan. */
const branchedFromOf = ({ branchedFrom, plan }: RunFacts): RunView["branchedFrom"] =>
  branchedFrom && plan.given ? { ...branchedFrom, changes: plan.given.changes } : branchedFrom;

// How a run came to its end, where only the server knows that and not its events.
function endedNow({ state, endingAnswer }: Progress, { endedAtLimit, endedUnread }: Seen) {
  const isCut = state === "ended" && endingAnswer === null && endedAtLimit !== undefined;
  const cut = isCut ? `${afterLimit(endedAtLimit)} the schedule ended this run.` : null;
  return endedUnread ? `${cut ?? "You ended this run."} ${nobodyKnows}` : cut;
}

/** What the page shows of a run: made only from what was saved and what happened. */
export function runView(run: RunFacts, events: readonly NumberedRunEvent[]): RunView {
  const { progress, proof } = progressOf(run, events);
  hideToldPaths(progress, withTaken(run, events));
  // A run that the runner never had, or lost, is ended by the server.
  if (run.endedAt !== null && progress.state === "running") {
    happen(progress, { number: 0, at: run.endedAt, event: { type: "ended" } });
    stopCounting(progress);
  }
  if (run.trouble && progress.state === "running") {
    progress.pause = { stepId: null, exitCode: null, ...run.trouble };
  }
  const isPreparing = progress.state === "running" && run.folder === null && !progress.pause;
  const workflow: Workflow = progress.workflow;
  return viewWithoutKeys({
    runId: run.runId,
    workId: run.workId,
    path: run.path,
    branchedFrom: branchedFromOf(run),
    workflow,
    state: stateOf(progress),
    now: isPreparing
      ? "Getting a separate folder ready for this run."
      : (endedNow(progress, run.seen) ?? nowSentence(progress, proof)),
    steps: stepsOf(progress, run.seen),
    loops: loopsOf(progress),
    requests: requestsOf(progress, run.folder),
    ...(progress.answered.length > 0 && { answered: progress.answered }),
    ...permissionsOf(progress, events, run.folder),
    pause: progress.pause && { ...progress.pause, actions: actionsFor(progress.pause) },
    startedAt: run.startedAt,
    endedAt: progress.endedAt,
    mergedAt: run.mergedAt,
    ...planOf(run, events),
    ...(run.plan.begunFrom && { begunFrom: run.plan.begunFrom }),
  });
}
