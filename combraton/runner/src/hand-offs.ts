// What the steps before a step hand on to it.
import type { Step } from "@combraton/drawing";

import { besideResult } from "./answer.ts";
import type { Finished, RunHistory } from "./history.ts";
import { type NewText, newTexts } from "./new-texts.ts";
import type { RunInput, SaidBefore } from "./runs.ts";

/** Longer texts of earlier steps are cut, so that the agent's own task stays in sight. */
const MOST_OF_A_TEXT = 4000;
// The app refuses a message of more than 120,000 characters. Beside these there is room for the longest
// goal, the longest output of a failed command and the notes from memory. 12 whole texts fit.
const MOST_OF_ALL = 50_000;
/** So much of each text stays, whatever the others need. The oldest one is often the plan. */
const LEAST_OF_A_TEXT = 1000;

/** The start of a text that can be long. */
export const keepStart = (text: string, most = MOST_OF_A_TEXT) =>
  text.length <= most ? text : `${text.slice(0, most)}\n[cut here]`;

/** The end of an output says what went wrong. */
export const keepEnd = (text: string, most: number) =>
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
  /** What the person made of it for this step. */
  readonly now: NewText;
}

interface Words {
  readonly ours: string;
  /** Our sentence about a command that was taken over. It is never cut, and takes no room. */
  readonly command: string;
  /** What an agent said or a command printed, as long as it is. */
  readonly text: string;
  readonly keep: (text: string, most: number) => string;
}
const noWords: Words = { ours: "", command: "", text: "", keep: keepStart };

const wordsOf = (step: Step, finished: Finished): Words => {
  switch (finished.kind) {
    case "reused": {
      const { result, said } = finished;
      // The answers of a question are in the drawing, so nobody else has said them.
      if (step.kind === "question") {
        const ours = `The person was asked: ${step.question}\nThe answer: ${result}`;
        return { ...noWords, ours };
      }
      if (step.kind === "check") return { ours: "", command: result, text: said, keep: keepEnd };
      return { ...noWords, text: lines(result, said) };
    }
    case "check": {
      const how = finished.exitCode === 0 ? "passed" : "did not pass";
      const ours = `The command "${finished.command}" ${how}.`;
      return { ...noWords, ours, text: finished.output.trim(), keep: keepEnd };
    }
    case "question":
      return noWords;
    case "agent": {
      const { result, said } = finished.end;
      const beside = besideResult(finished.end);
      return { ...noWords, text: lines(result, beside, said === result ? "" : said) };
    }
  }
};

/** Whether an answer stands with all that the person said. A second path may have it only as a result. */
const isSaid = (id: string, finished: Finished, said: readonly SaidBefore[]) =>
  finished.kind === "question" ||
  (finished.kind === "reused" &&
    said.some(({ answerOf, text }) => answerOf === id && text === finished.result));

interface Ended extends Words {
  readonly step: Step;
  readonly now: NewText;
}

// The steps before this one that have something to hand on, the nearest first.
function endedBefore(input: RunInput, step: Step, history: RunHistory): readonly Ended[] {
  const byId = new Map(input.workflow.steps.map((one) => [one.id, one]));
  const changed = newTexts(input, step.id).handOff;
  // A set also goes through what is added on the way.
  const before = new Set(step.after);
  for (const id of before) for (const one of byId.get(id)?.after ?? []) before.add(one);
  return [...before].flatMap((id) => {
    const earlier = byId.get(id);
    const finished = history.steps.get(id)?.finished;
    if (!earlier || finished == null || isSaid(id, finished, history.said)) return [];
    // It stands for the result that the person saw. A step that ran again on this path has a new one.
    const now = finished.kind === "reused" ? changed(id) : undefined;
    return [{ step: earlier, now, ...wordsOf(earlier, finished) }];
  });
}

const lengthOf = ({ text, keep }: Words, most = MOST_OF_A_TEXT) => keep(text, most).length;
const sumOf = (lengths: readonly number[]) => lengths.reduce((sum, length) => sum + length, 0);

/**
 * How much each may have, so that all fit into the room. What a short one leaves goes to the long ones.
 * Without an end when all fit as they are.
 */
export function evenShare(lengths: readonly number[], room: number): number {
  let left = room;
  let count = lengths.length;
  for (const length of lengths.toSorted((one, other) => one - other)) {
    const share = Math.floor(left / count);
    if (length > share) return share;
    left -= length;
    count -= 1;
  }
  return Infinity;
}

/** How much is told of each text that the person did not change. Without an entry it is a whole one. */
function sharesOf(ended: readonly Ended[], step: Step): ReadonlyMap<string, number> {
  const told = ended.filter(({ now }) => now === undefined);
  const straight = told.filter((one) => step.after.includes(one.step.id));
  const older = told.filter((one) => !straight.includes(one));
  // The person's own words are never cut. They count for one text, and what they left out for nothing.
  const written = sumOf(ended.map(({ now }) => keepStart(now ?? "").length));
  const forStraight = MOST_OF_ALL - written;
  const even = evenShare(
    straight.map((one) => lengthOf(one)),
    forStraight,
  );
  const share = Math.min(MOST_OF_A_TEXT, Math.max(LEAST_OF_A_TEXT, even));
  // The least of each older one is set aside before the nearest of them gets more.
  const least = sumOf(older.map((one) => lengthOf(one, LEAST_OF_A_TEXT)));
  let room = forStraight - sumOf(straight.map((one) => lengthOf(one, share))) - least;
  const shares = new Map(straight.map((one) => [one.step.id, share]));
  for (const one of older) {
    const most = Math.min(MOST_OF_A_TEXT, LEAST_OF_A_TEXT + Math.max(0, room));
    room -= lengthOf(one, most) - lengthOf(one, LEAST_OF_A_TEXT);
    shares.set(one.step.id, most);
  }
  return shares;
}

/**
 * What all steps before this one hand on to it, in the order of the drawing. When that is too much
 * together, the oldest are cut first, down to their beginning. Those with an arrow straight to this
 * one are cut only when they alone are too much.
 */
export function handOffs(input: RunInput, step: Step, history: RunHistory): readonly HandOff[] {
  const ended = endedBefore(input, step, history);
  const shares = sharesOf(ended, step);
  const handed = new Map(
    ended.map(({ command, text, keep, ...one }) => {
      const theirs = lines(command, keep(text, shares.get(one.step.id) ?? MOST_OF_A_TEXT));
      return [one.step.id, { ...one, theirs }];
    }),
  );
  return input.workflow.steps.flatMap(({ id }) => handed.get(id) ?? []);
}
