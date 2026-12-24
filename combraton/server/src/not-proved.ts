// The one list of what is not proved. The receipt, the comparison and the merge all show this one.
import type { Step } from "@combraton/drawing";
import type { StepView } from "@combraton/drawing/views";

import { isAfter, type Proof } from "./proof.ts";
import { changedBy, type EndedRound } from "./run-past.ts";

/** A run so far, with what it took over from a first path. */
export interface Past {
  readonly isOver: boolean;
  readonly steps: readonly { readonly step: Step; readonly view: StepView }[];
  readonly rounds: readonly EndedRound[];
  readonly proof: Proof;
}

type OneStep = Past["steps"][number];

const lastRound = ({ rounds }: Past, { step }: OneStep) =>
  rounds.findLast((round) => round.step.id === step.id);

/** How a check or an agent failed. Of a review that wants changes, `reviewProblem` tells. */
const failure = (past: Past, one: OneStep) => {
  if (one.step.kind === "check") return "did not pass";
  return lastRound(past, one)?.end.outcome === "done" ? null : "did not finish its work";
};

const stepProblem = (past: Past, one: OneStep): string | null => {
  switch (one.view.state) {
    case "done":
      return null;
    case "failed":
      return failure(past, one);
    case "stopped":
      return "was stopped before its end";
    case "waiting":
      return past.isOver ? "did not run" : "has not run yet";
    case "working":
    case "needsYou":
      return "is not finished yet";
  }
};

const checkProblem = ({ proof }: Past, { step, view }: OneStep): string | null => {
  if (step.kind !== "check" || proof.counts.has(step.id)) return null;
  if (view.reused) {
    return proof.passed.has(step.id)
      ? "ran only on the first path, not here"
      : "did not pass on the first path, and it did not run here";
  }
  return view.state === "done" ? "passed before the last change" : null;
};

const changeProblem = ({ rounds, proof }: Past, { step }: OneStep) => {
  const last = rounds.findLast((round) => round.step.id === step.id && changedBy(round).length > 0);
  if (!last || !isAfter(last.number, proof.last)) return [];
  const wasReviewed = rounds.some(
    ({ end, number }) => end.verdict === "approved" && number > last.number,
  );
  return [
    wasReviewed
      ? `An agent approved what "${step.name}" changed, but no command checked it.`
      : `Nothing checked what "${step.name}" changed.`,
  ];
};

const reviewProblem = (past: Past, one: OneStep) => {
  if (one.step.kind !== "review" || one.view.state === "waiting") return null;
  return lastRound(past, one)?.end.verdict === "sendBack" ? "did not approve the work" : null;
};

/** What the person has to know before they trust the work. It is never empty without a proof. */
export const notProved = (past: Past): readonly string[] => {
  const problems = past.steps.flatMap((one) => {
    const how = checkProblem(past, one) ?? stepProblem(past, one) ?? reviewProblem(past, one);
    return [...(how === null ? [] : [`"${one.step.name}" ${how}.`]), ...changeProblem(past, one)];
  });
  const isProved = past.proof.counts.size > 0;
  return problems.length === 0 && !isProved ? ["No command checked this work."] : problems;
};
