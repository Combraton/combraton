// The few things that the receipt and the comparison both say, in the same words.
import { capital, costLine, listed, quoted, thePath, type Workflow } from "@combraton/drawing";
import type {
  BranchedFrom,
  GivenChange,
  PathName,
  Receipt,
  RunView,
} from "@combraton/drawing/views";

/** A path as a heading. */
export const pathNames: Readonly<Record<PathName, string>> = {
  first: "First path",
  second: "New path",
};

export { capital, thePath };

/** The other of the two paths. */
export const otherPath = (path: PathName): PathName => (path === "first" ? "second" : "first");

/** "1 file" or "3 files". */
export const counted = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

/** What it cost, with "Cost:" in front of an amount. A missing one is a sentence of its own. */
export const costWords = (receipt: Pick<Receipt, "cost" | "costMissingFor">): string =>
  receipt.cost === null ? costLine(receipt) : `Cost: ${costLine(receipt)}`;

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

/** What each change is about: the parts that say something else, and those that were left out. */
export function changedParts(changes: readonly GivenChange[], { steps }: Workflow) {
  const nameOf = (change: GivenChange) => {
    if (change.part === "brief") return "its text";
    if (change.part === "goal") return "the goal";
    if (change.part === "memory") return "";
    const from = steps.find(({ id }) => id === change.stepId)?.name;
    return from === undefined ? "a hand-off" : `what ${quoted(from)} handed on`;
  };
  const isGone = (change: GivenChange) => change.part === "memory" || change.text === null;
  const named = (all: readonly GivenChange[]) => all.map(nameOf).filter((name) => name !== "");
  const notes = changes.filter(({ part }) => part === "memory").length;
  const count = notes === 0 ? [] : [counted(notes, "note from memory", "notes from memory")];
  return {
    rewritten: named(changes.filter((change) => !isGone(change))),
    leftOut: [...named(changes.filter(isGone)), ...count],
  };
}

const changesSentence = (changes: readonly GivenChange[], workflow: Workflow): string => {
  const { rewritten, leftOut } = changedParts(changes, workflow);
  const did = [
    ...(rewritten.length === 0 ? [] : [`changed ${listed(rewritten)}`]),
    ...(leftOut.length === 0 ? [] : [`left out ${listed(leftOut)}`]),
  ];
  return did.length === 0 ? "" : `Only for this step, you ${did.join(", and ")}.`;
};

/** How the new path started: from which step, what the person changed for it, and their note. */
export function branchWords(
  { stepId, kind, note, changes = [] }: BranchedFrom,
  workflow: Workflow,
): string {
  const step = workflow.steps.find(({ id }) => id === stepId);
  const name = step ? `“${step.name}”` : "a step";
  const how =
    kind === "redo" ? `You did ${name} again.` : `You kept ${name} and tried what follows again.`;
  const said = note.trim() === "" ? "" : `Your note: “${note.trim()}”`;
  return [how, changesSentence(changes, workflow), said].filter((one) => one !== "").join(" ");
}
