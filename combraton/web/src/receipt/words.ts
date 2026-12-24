// The few things that the receipt and the comparison both say, in the same words.
import { agentNames, type Workflow } from "@combraton/drawing";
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

/** The first few names, and how many more there are. */
export function someOf(names: readonly string[], most = 3): string {
  if (names.length <= most) return names.join(", ");
  return `${names.slice(0, most).join(", ")} and ${names.length - most} more`;
}

/** What it cost. What no agent reported is never shown as nothing or as zero. */
export function costWords({ cost, costMissingFor }: Pick<Receipt, "cost" | "costMissingFor">) {
  if (cost === null) return "Not reported";
  const amount = cost > 0 && cost < 0.01 ? "Less than $0.01" : `$${cost.toFixed(2)}`;
  if (costMissingFor.length === 0) return amount;
  const missing = costMissingFor.map((agent) => agentNames[agent]).join(" and ");
  return `${amount}, without ${missing}, which did not report it`;
}

/** How long a run has taken, to the minute. */
export function timeWords(milliseconds: number): string {
  const minutes = Math.round(milliseconds / 60_000);
  if (minutes < 1) return "Less than a minute";
  if (minutes < 60) return counted(minutes, "minute");
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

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
