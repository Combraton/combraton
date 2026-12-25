import type { Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";

import { type LoopWords, loopNow, loopWords } from "./words.ts";

interface Told extends LoopWords {
  readonly key: string;
  readonly name: string;
}

const toldOf = (workflow: Workflow, run: RunView | null, ids: readonly string[]) =>
  workflow.loops
    .filter((loop) => ids.includes(loop.from))
    .map((loop): Told => {
      const from = workflow.steps.find((step) => step.id === loop.from);
      const words = loopWords(from, loop, loopNow(run, loop));
      return { ...words, key: `${loop.from} ${loop.backTo}`, name: from?.name ?? "" };
    });

// Each round has the name of its step where they differ.
function Rounds({ told }: { readonly told: readonly Told[] }) {
  const differ = told.some(({ round }) => round !== told[0]?.round);
  return (differ ? told : told.slice(0, 1)).map(({ key, name, round, gone }) => (
    <span key={key} className={gone ? "block font-semibold text-foreground" : "block"}>
      {differ ? `${name}: ${round}` : round}
    </span>
  ));
}

/** The words of the loops that start at the cards of one row. */
export function LoopNotes({
  workflow,
  run,
  ids,
}: {
  readonly workflow: Workflow;
  readonly run: RunView | null;
  readonly ids: readonly string[];
}) {
  const all = toldOf(workflow, run, ids);
  // The loops that go back for the same reason stand under one sentence.
  const reasons = [...new Set(all.map(({ why }) => why))];
  const isBelowGiven =
    reasons.length > 0 &&
    workflow.steps.some((step) => ids.includes(step.id) && "gives" in step && step.gives !== "");
  return (
    // On a phone it stands under the cards, below the words of their arrows and over the lines.
    <ul
      className={`relative flex flex-col items-end gap-2 text-right text-xs leading-4 @xl:mt-0 @xl:items-start @xl:ps-10 @xl:text-left ${isBelowGiven ? "mt-5" : ""}`}
    >
      {reasons.map((why) => (
        <li key={why} className="bg-background text-muted-foreground">
          {why}
          <Rounds told={all.filter((one) => one.why === why)} />
        </li>
      ))}
    </ul>
  );
}
