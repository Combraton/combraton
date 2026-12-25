// The list "What changed" beside a drawing: only what the run itself says, newest first.
import { showSentence } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { filled } from "./words.ts";

/** One entry of the list, with the step that a click on it opens. */
export interface Told {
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

/** What the steps of a run told when they ended. What was taken over did not happen in it. */
export function changesTold(run: RunView, values: WorkView["values"]): readonly Told[] {
  const { workflow } = run;
  const ended = run.steps
    .filter(({ state, line, reused, endedAt }) => {
      const isOver = state === "done" || state === "failed";
      return isOver && !reused && endedAt !== null && line.trim() !== "";
    })
    .toReversed()
    .toSorted((one, other) => (other.endedAt ?? "").localeCompare(one.endedAt ?? ""));
  return ended.flatMap(({ stepId, line }) => {
    const step = workflow.steps.find(({ id }) => id === stepId);
    if (!step) return [];
    const [head, rest] = firstSentence(showSentence(line));
    // Beside an answer of the person stands what they were asked.
    const asked = step.kind === "question" ? filled(step.question, workflow, values) : "";
    return [{ stepId, head, rest: rest || showSentence(asked), name: showSentence(step.name) }];
  });
}
