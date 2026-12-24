// The few things that the receipt and the comparison both say, in the same words.
import { costLine, type Workflow } from "@combraton/drawing";
import type { BranchedFrom, PathName, Receipt, RunView } from "@combraton/drawing/views";

/** A path as a heading. */
export const pathNames: Readonly<Record<PathName, string>> = {
  first: "First path",
  second: "Second path",
};

/** A path in the middle of a sentence. */
export const thePath: Readonly<Record<PathName, string>> = {
  first: "the first path",
  second: "the second path",
};

/** The other of the two paths. */
export const otherPath = (path: PathName): PathName => (path === "first" ? "second" : "first");

/** "1 file" or "3 files". */
export const counted = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

/** What it cost, with "Cost:" in front of an amount. A missing one is a sentence of its own. */
export const costWords = (receipt: Pick<Receipt, "cost" | "costMissingFor">): string =>
  receipt.cost === null ? costLine(receipt) : `Cost: ${costLine(receipt)}`;

/** The same words with a capital first letter, to begin a sentence. */
export const capital = (words: string): string =>
  `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** Whether a run will not go on by itself or by an answer. A paused one still can. */
export const isOver = ({ state }: Pick<RunView, "state">): boolean =>
  state === "done" || state === "ended";

/** Changes when a run has news that its receipt or a comparison may show. */
export const newsOf = (run: RunView): string =>
  [
    run.state,
    run.endedAt,
    run.mergedAt,
    ...run.steps.map(({ state, round, proved }) => `${state} ${round} ${proved}`),
  ].join();

/** How a second path started, with the person's note, in one or two sentences. */
export function branchWords({ stepId, kind, note }: BranchedFrom, workflow: Workflow): string {
  const step = workflow.steps.find(({ id }) => id === stepId);
  const name = step ? `"${step.name}"` : "a step";
  const how =
    kind === "redo" ? `You did ${name} again.` : `You kept ${name} and tried what follows again.`;
  return note.trim() === "" ? how : `${how} Your note: "${note.trim()}"`;
}
