// The one list of what is not proved. The receipt, the comparison and the merge all show this one.
import { asSentence, listed, oneLine, type Step } from "@combraton/drawing";
import type { StepView } from "@combraton/drawing/views";

import { isAfter, type Proof } from "./proof.ts";
import { changedBy, type EndedRound } from "./run-past.ts";
import { someNames } from "./words.ts";

/** A run so far, with what it took over. */
export interface Past {
  readonly isOver: boolean;
  /** Where that was done, such as "on the first path". */
  readonly takenWhere: string;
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

/** What the card of a command says that a stop of the app cut off. */
const stopOfApp = ({ step, view: { warning } }: OneStep) =>
  step.kind === "check" && warning !== null ? [warning] : [];

const stepProblem = (past: Past, one: OneStep): string | null => {
  switch (one.view.state) {
    case "done":
      return null;
    case "failed":
      return failure(past, one);
    case "stopped":
      return ["was stopped before its end", ...stopOfApp(one)].join(". ");
    case "waiting":
      return past.isOver ? "did not run" : "has not run yet";
    case "working":
    case "needsYou":
      return "is not finished yet";
  }
};

const checkProblem = ({ proof, takenWhere }: Past, { step, view }: OneStep): string | null => {
  if (step.kind !== "check" || proof.counts.has(step.id)) return null;
  if (view.reused) {
    return proof.passed.has(step.id)
      ? `ran only ${takenWhere}, not here`
      : `did not pass ${takenWhere}, and it did not run here`;
  }
  const command = proof.passed.get(step.id);
  switch (command?.standing) {
    case "older":
      return "passed before the last change";
    case "unknown":
      return "passed, but nobody knows whether the files changed since";
    case "changedFiles":
      return command.files === undefined
        ? null
        : `passed, but it changed files itself: ${someNames(command.files.changed)}`;
    default:
      return null;
  }
};

/** A command that is green says nothing about files that were made after it began. */
const newFilesProblem = ({ steps, proof }: Past, { step }: OneStep) => {
  const made = proof.made.get(step.id);
  if (made === undefined) return [];
  const greens = steps.filter((one) => proof.counts.has(one.step.id));
  const early = greens.filter((one) => {
    const command = proof.passed.get(one.step.id);
    return command !== undefined && command.start < made.end;
  });
  const others = early.filter((one) => one.step.id !== step.id);
  // Its own command never ran on them either. That matters only when no other one did.
  if (others.length === 0 && (early.length === 0 || greens.length > 1)) return [];
  const { count } = made.added;
  const [files, them] = count === 1 ? ["1 new file", "it"] : [`${count} new files`, "them"];
  const how =
    others.length === 0
      ? `made ${files} itself, and no command ran on ${them}`
      : `made ${files}, and ${listed(others.map((one) => `“${one.step.name}”`))} ran before that`;
  return [`“${step.name}” ${how}: ${someNames(made.added)}.`];
};

const changeProblem = ({ rounds, proof }: Past, { step }: OneStep) => {
  const last = rounds.findLast((round) => round.step.id === step.id && changedBy(round).length > 0);
  if (!last || !isAfter(last.number, proof.last)) return [];
  const wasReviewed = rounds.some(
    ({ end, number }) => end.verdict === "approved" && number > last.number,
  );
  return [
    wasReviewed
      ? `An agent approved what “${step.name}” changed, but no command checked it.`
      : `Nothing checked what “${step.name}” changed.`,
  ];
};

const reviewProblem = (past: Past, one: OneStep) => {
  if (one.step.kind !== "review" || one.view.state === "waiting") return null;
  return lastRound(past, one)?.end.verdict === "sendBack" ? "did not approve the work" : null;
};

// The usual places and names of tests in common languages. A file that they miss does no harm.
const code = String.raw`\.(?:[cm]?[jt]sx?|py|go|rb|rs|java|kt|cs|swift|scala|php|exs?|c|cc|cpp)$`;
const testFiles = [
  new RegExp(String.raw`(^|/)(tests?|__tests__)/.*${code}`),
  new RegExp(String.raw`([._-](test|spec)|(^|/)test_[^/]*)${code}`),
  /(Tests?|Spec)\.(java|kt|cs|swift|scala|php)$/,
];

/**
 * Names the tests among files that were there before and that a run removed or rewrote lines of: a
 * command that runs them says less about the work then. `olderIn` picks those files.
 */
export const testsChanged = (files: readonly string[]): readonly string[] => {
  const tests = files.filter((file) => testFiles.some((usual) => usual.test(file)));
  if (tests.length === 0) return [];
  const named = someNames({ paths: tests, count: tests.length });
  return [`Tests that were there before were changed in this run: ${named}.`];
};

// In the words of the agent. That a part was not looked at is more than any other line here can tell.
const notChecked = ({ step, view }: OneStep) =>
  (view.notChecked ?? []).map((one) =>
    asSentence(`Not checked in “${step.name}”: ${oneLine(one)}`),
  );

const filesNotKept = ({ rounds }: Past, { step }: OneStep) => {
  const count = rounds
    .filter((round) => round.step.id === step.id)
    .reduce((sum, { end }) => sum + (end.madeLeftOut ?? 0), 0);
  if (count === 0) return [];
  const [files, names] = count === 1 ? ["file", "its name"] : ["files", "their names"];
  return [
    `“${step.name}” told of ${count} more ${files} outside of the project, and nobody kept ${names}.`,
  ];
};

/** What the person has to know before they trust the work. It is never empty without a proof. */
export const notProved = (past: Past, older: readonly string[]): readonly string[] => {
  const problems = past.steps.flatMap((one) => {
    const how = checkProblem(past, one) ?? stepProblem(past, one) ?? reviewProblem(past, one);
    return [
      ...(how === null ? [] : [asSentence(`“${one.step.name}” ${how}`)]),
      ...changeProblem(past, one),
      ...newFilesProblem(past, one),
    ];
  });
  const isProved = past.proof.counts.size > 0;
  const unproved =
    problems.length === 0 && !isProved ? ["No command checked this work."] : problems;
  return [
    ...past.steps.flatMap(notChecked),
    ...unproved,
    ...past.steps.flatMap((one) => filesNotKept(past, one)),
    ...testsChanged(older),
  ];
};
