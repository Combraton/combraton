// The sentences about what is different in the loops.
import { type Drawings, type Pair, type Said, say, stepCalled } from "./change-words.ts";
import { capital } from "./words.ts";
import type { Loop, Step, Workflow } from "./workflow.ts";

/** How often a loop can go back, as every place says it: "at most 2 times". */
export const timesAtMost = (max: number): string =>
  max === 1 ? "at most once" : `at most ${max} times`;

/** What a new step can also do when a loop starts at it: " and can send it back, at most 3 times". */
export function sendsBack(step: Step, what: "it" | "the work", { loops }: Workflow): string {
  const loop = loops.find(({ from }) => from === step.id);
  return loop ? ` and can send ${what} back, ${timesAtMost(loop.max)}` : "";
}

// How a sentence calls the step that sends the work back.
function sender(step: Step, { steps }: Workflow): string {
  const onlyReview =
    step.kind === "review" && steps.filter(({ kind }) => kind === "review").length < 2;
  return onlyReview ? "The review" : capital(stepCalled(step));
}

// The loops of one step, those that lead to the same step in both drawings side by side.
function compare([old, step]: Pair, { before, after, pairs }: Drawings) {
  const oldId = (id: string) => pairs.find(([, now]) => now.id === id)?.[0].id ?? id;
  const gone = before.loops.filter(({ from }) => from === old.id);
  const kept: { readonly was: Loop; readonly now: Loop }[] = [];
  const came: Loop[] = [];
  for (const now of after.loops.filter(({ from }) => from === step.id)) {
    const index = gone.findIndex(({ backTo }) => backTo === oldId(now.backTo));
    const [was] = index < 0 ? [] : gone.splice(index, 1);
    if (was) kept.push({ was, now });
    else came.push(now);
  }
  return { gone, kept, came };
}

function changesOf(pair: Pair, drawings: Drawings): readonly Said[] {
  const { before, after } = drawings;
  const { gone, kept, came } = compare(pair, drawings);
  const who = sender(pair[1], after);
  const to = (loop: Loop, { steps }: Workflow) => {
    const step = steps.find(({ id }) => id === loop.backTo);
    return step ? stepCalled(step) : "a step that does not exist";
  };
  const several = kept.length + came.length > 1;
  const limits = kept
    .filter(({ was, now }) => was.max !== now.max)
    .map(
      ({ now }) =>
        `${who} now goes back ${several ? `to ${to(now, after)} ` : ""}${timesAtMost(now.max)}`,
    );
  const added = came.map((loop, index) => {
    if (index < gone.length) return `${who} now goes back to ${to(loop, after)}`;
    return several
      ? `${who} can now also send the work back to ${to(loop, after)}, ${timesAtMost(loop.max)}`
      : `${who} can now send the work back, ${timesAtMost(loop.max)}`;
  });
  const without = `${who} no longer sends the work back`;
  const removed = gone.slice(came.length).map((loop) => `${without} to ${to(loop, before)}`);
  const none = kept.length + came.length === 0 && gone.length > 0;
  return [...limits, ...added, ...(none ? [without] : removed)].map((text) => say(55, text));
}

/** What is different in the loops of the steps that are in both drawings. */
export const describeLoopChanges = (drawings: Drawings): readonly Said[] =>
  drawings.pairs.flatMap((pair) => changesOf(pair, drawings));
