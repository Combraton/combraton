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
const oneSentence = /^(.+?[.!?]["”)]?)\s+(?=["“(]?[\p{Lu}\p{N}])(.+)$/u;

/** The first sentence, without its full stop as in a heading, and what comes after it. */
export function firstSentence(text: string): readonly [string, string] {
  const line = text.trim().replaceAll(/\s+/g, " ");
  const [, first = line, rest = ""] = oneSentence.exec(line) ?? [];
  return [first.replace(/(?<!\.)\.$/, ""), rest];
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
