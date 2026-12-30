// What the steps before a step hand on to it.
import type { Step } from "@combraton/drawing";

import { besideResult } from "./answer.ts";
import type { Finished, RunHistory } from "./history.ts";
import type { RunInput, SaidBefore } from "./runs.ts";

/** Longer texts of earlier steps are cut, so that the agent's own task stays in sight. */
const MOST_OF_A_TEXT = 4000;
// The app refuses a message of more than 120,000 characters. Beside these there is room for the longest
// goal, the longest output of a failed command and the notes from memory. 12 whole texts fit.
const MOST_OF_ALL = 50_000;
/** Of the oldest texts at least the beginning stays, because it says what came out. */
const LEAST_OF_A_TEXT = 200;

/** The start of a text that can be long. */
export const keepStart = (text: string, most = MOST_OF_A_TEXT) =>
  text.length <= most ? text : `${text.slice(0, most)}\n[cut here]`;

/** The end of an output says what went wrong. */
const keepEnd = (text: string, most: number) =>
  text.length <= most ? text : `[cut here]\n${text.slice(-most)}`;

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

const resultOf = (
  step: Step,
  finished: Finished,
  most: number,
): Omit<HandOff, "step" | "isTaken"> => {
  switch (finished.kind) {
    case "reused":
      // The answers of a question are in the drawing, so nobody else has said them.
      if (step.kind === "question") {
        const ours = `The person was asked: ${step.question}\nThe answer: ${finished.result}`;
        return { ours, theirs: "" };
      }
      if (step.kind === "check") {
        return { ours: "", theirs: lines(finished.result, keepEnd(finished.said, most)) };
      }
      return { ours: "", theirs: keepStart(lines(finished.result, finished.said), most) };
    case "check": {
      const how = finished.exitCode === 0 ? "passed" : "did not pass";
      const ours = `The command "${finished.command}" ${how}.`;
      return { ours, theirs: keepEnd(finished.output.trim(), most) };
    }
    case "question":
      return { ours: "", theirs: "" };
    case "agent": {
      const { result, said } = finished.end;
      const beside = besideResult(finished.end);
      const theirs = keepStart(lines(result, beside, said === result ? "" : said), most);
      return { ours: "", theirs };
    }
  }
};

/** Whether an answer stands with all that the person said. A second path may have it only as a result. */
const isSaid = (id: string, finished: Finished, said: readonly SaidBefore[]) =>
  finished.kind === "question" ||
  (finished.kind === "reused" &&
    said.some(({ answerOf, text }) => answerOf === id && text === finished.result));

interface Ended {
  readonly step: Step;
  readonly finished: Finished;
}

// The steps before this one that have something to hand on, the nearest first.
function endedBefore(input: RunInput, step: Step, history: RunHistory): readonly Ended[] {
  const byId = new Map(input.workflow.steps.map((one) => [one.id, one]));
  // A set also goes through what is added on the way.
  const before = new Set(step.after);
  for (const id of before) for (const one of byId.get(id)?.after ?? []) before.add(one);
  return [...before].flatMap((id) => {
    const earlier = byId.get(id);
    const finished = history.steps.get(id)?.finished;
    if (!earlier || finished == null || isSaid(id, finished, history.said)) return [];
    return [{ step: earlier, finished }];
  });
}

// How much each step with an arrow straight to this one may hand on: a whole text, or an even share
// when these alone are too much.
function mostOfStraight(straight: readonly Ended[]): number {
  const lengths = straight.map(
    ({ step, finished }) => resultOf(step, finished, MOST_OF_A_TEXT).theirs.length,
  );
  const all = lengths.reduce((sum, length) => sum + length, 0);
  return all <= MOST_OF_ALL ? MOST_OF_A_TEXT : Math.floor(MOST_OF_ALL / straight.length);
}

/**
 * What all steps before this one hand on to it, in the order of the drawing. When that is too much
 * together, the oldest are cut first. Those with an arrow straight to this one are cut only when they
 * alone are too much.
 */
export function handOffs(input: RunInput, step: Step, history: RunHistory): readonly HandOff[] {
  const isStraight = (one: Ended) => step.after.includes(one.step.id);
  const ended = endedBefore(input, step, history);
  const ofStraight = mostOfStraight(ended.filter(isStraight));
  const handed = new Map<string, HandOff>();
  let room = MOST_OF_ALL;
  for (const one of ended) {
    const most = isStraight(one)
      ? ofStraight
      : Math.min(MOST_OF_A_TEXT, Math.max(LEAST_OF_A_TEXT, room));
    const result = resultOf(one.step, one.finished, most);
    room -= result.theirs.length;
    handed.set(one.step.id, {
      step: one.step,
      isTaken: one.finished.kind === "reused",
      ...result,
    });
  }
  return input.workflow.steps.flatMap(({ id }) => handed.get(id) ?? []);
}
