// The list "What changed" beside a drawing: only what the run itself says, newest first.
import { showSentence } from "@combraton/drawing";
import type { RunLog, RunView, StepView, WorkView } from "@combraton/drawing/views";

import { type Happened, inLog } from "./changes-log.ts";
import { filled } from "./words.ts";

/** One entry of the list, with the step that a click on it opens, and what of that step. */
export interface Told {
  readonly key: string;
  readonly opens: "chat" | "changes";
  readonly stepId: string;
  readonly head: string;
  readonly rest: string;
  readonly name: string;
}

// A full stop inside "v1.2" or "send.ts" ends no sentence, and a new one begins with a capital.
const ends = /[.!?]["”)]?(?=\s+["“(]?[\p{Lu}\p{N}])/gu;
// Nor does one after the number of a point, a single letter or a word that is always cut short.
const isShort =
  /(?:^|[\s"“(])(?:\d+|\p{L}|e\.g|i\.e|vs|cf|approx|incl|nr|fig|mr|mrs|ms|dr|prof|st)$/iu;

/** The first sentence, without its full stop as in a heading, and what comes after it. */
export function firstSentence(text: string): readonly [string, string] {
  const line = text.trim().replaceAll(/\s+/g, " ");
  const end = [...line.matchAll(ends)].find(
    ({ 0: sign, index }) => !sign.startsWith(".") || !isShort.test(line.slice(0, index)),
  );
  const length = end ? end.index + end[0].length : line.length;
  return [line.slice(0, length).replace(/(?<!\.)\.$/, ""), line.slice(length).trim()];
}

const isTold = ({ state, line, reused, endedAt }: StepView) =>
  (state === "done" || state === "failed") && !reused && endedAt !== null && line.trim() !== "";

// What each step told when it ended last. What was taken over did not happen in this run.
const resultsOf = ({ workflow, steps }: RunView, values: WorkView["values"]): Happened[] =>
  steps.filter(isTold).flatMap(({ stepId, line, endedAt }) => {
    const step = workflow.steps.find(({ id }) => id === stepId);
    if (!step) return [];
    // Beside an answer of the person stands what they were asked.
    const more = step.kind === "question" ? filled(step.question, workflow, values) : "";
    return [{ key: stepId, at: endedAt ?? "", step, says: line, more }];
  });

// The log tells the end of a check that its result tells too, and that a review sent the work back
// as long as its result still says why.
function eachOnce(results: readonly Happened[], logged: readonly Happened[]): Happened[] {
  const isResult = ({ step, at }: Happened) =>
    step.kind === "check" && results.some((one) => one.step.id === step.id && one.at === at);
  const isSentBack = ({ step, at }: Happened) =>
    step.kind === "review" && logged.some((one) => one.step.id === step.id && one.at >= at);
  return [...logged.filter((one) => !isResult(one)), ...results.filter((one) => !isSentBack(one))];
}

/**
 * What happened in a run, the newest first: what each step told when it ended last, and from the
 * log what a later round has replaced. Without `log` it is only the first.
 */
export function changesTold(
  run: RunView,
  values: WorkView["values"],
  log: RunLog["lines"] | null,
): readonly Told[] {
  const order = run.workflow.steps.map(({ id }) => id);
  const all = eachOnce(resultsOf(run, values), inLog(run.workflow, log ?? []));
  return all
    .toSorted((one, other) => order.indexOf(other.step.id) - order.indexOf(one.step.id))
    .toSorted((one, other) => other.at.localeCompare(one.at))
    .map(({ key, step, says, more }) => {
      const [head, rest] = firstSentence(showSentence(says));
      const { changedFiles = 0 } = run.steps.find(({ stepId }) => stepId === step.id) ?? {};
      const opens = changedFiles > 0 ? "changes" : "chat";
      const name = showSentence(step.name);
      return { key, stepId: step.id, opens, head, rest: rest || showSentence(more), name };
    });
}
