// What the steps before a step hand on to it.
import type { Step } from "@combraton/drawing";

import { besideResult } from "./answer.ts";
import type { Finished, RunHistory } from "./history.ts";
import type { RunInput, SaidBefore } from "./runs.ts";

/** Longer texts of earlier steps are cut, so that the agent's own task stays in sight. */
const MOST_OF_A_TEXT = 4000;

/** The start of a text that can be long. */
export const keepStart = (text: string) =>
  text.length <= MOST_OF_A_TEXT ? text : `${text.slice(0, MOST_OF_A_TEXT)}\n[cut here]`;

/** The end of an output says what went wrong. */
const keepEnd = (text: string) =>
  text.length <= MOST_OF_A_TEXT ? text : `[cut here]\n${text.slice(-MOST_OF_A_TEXT)}`;

/** The texts that are not empty, one under the other. */
export const lines = (...texts: readonly string[]) =>
  texts.filter((text) => text !== "").join("\n");

/** What one earlier step hands on. */
export interface HandOff {
  readonly step: Step;
  /** What the app itself says of it, or nothing. */
  readonly ours: string;
  /** What an agent said or a command printed. */
  readonly theirs: string;
  /** Whether it was taken over from the first path, so that the person has seen it there. */
  readonly isTaken: boolean;
}

const resultOf = (step: Step, finished: Finished): Omit<HandOff, "step" | "isTaken"> => {
  switch (finished.kind) {
    case "reused":
      // The answers of a question are in the drawing, so nobody else has said them.
      if (step.kind === "question") {
        const ours = `The person was asked: ${step.question}\nThe answer: ${finished.result}`;
        return { ours, theirs: "" };
      }
      if (step.kind === "check") {
        return { ours: "", theirs: lines(finished.result, keepEnd(finished.said)) };
      }
      return { ours: "", theirs: keepStart(lines(finished.result, finished.said)) };
    case "check": {
      const how = finished.exitCode === 0 ? "passed" : "did not pass";
      const ours = `The command "${finished.command}" ${how}.`;
      return { ours, theirs: keepEnd(finished.output.trim()) };
    }
    case "question":
      return { ours: "", theirs: "" };
    case "agent": {
      const { result, said } = finished.end;
      const beside = besideResult(finished.end);
      const theirs = keepStart(lines(result, beside, said === result ? "" : said));
      return { ours: "", theirs };
    }
  }
};

/** Whether an answer stands with all that the person said. A second path may have it only as a result. */
const isSaid = (id: string, finished: Finished, said: readonly SaidBefore[]) =>
  finished.kind === "question" ||
  (finished.kind === "reused" &&
    said.some(({ answerOf, text }) => answerOf === id && text === finished.result));

/** What all steps before this one hand on to it, in the order of the drawing. */
export function handOffs(input: RunInput, step: Step, history: RunHistory): readonly HandOff[] {
  const { steps } = input.workflow;
  const before = new Set(step.after);
  // From the end, so that a step's own arrows are known before the steps they come from.
  for (let size = 0; size !== before.size;) {
    size = before.size;
    for (const { id, after } of steps) if (before.has(id)) for (const one of after) before.add(one);
  }
  return steps
    .filter(({ id }) => before.has(id))
    .flatMap((earlier) => {
      const finished = history.steps.get(earlier.id)?.finished;
      if (finished == null || isSaid(earlier.id, finished, history.said)) return [];
      const isTaken = finished.kind === "reused";
      return [{ step: earlier, isTaken, ...resultOf(earlier, finished) }];
    });
}
