// What a person typed into the questions of a drawing, when a proposal changes it. An answer never comes
// under another question, and none goes away without a word.
import { quoted, type Workflow } from "@combraton/drawing";

import type { WorkRecord } from "./records.ts";
import type { ProposalRecord } from "./store-proposals.ts";

type Values = Readonly<Record<string, string>>;
type Filled = Pick<WorkRecord, "workflow" | "values">;

const asks = (one: Workflow | null, { id, ask }: Workflow["blanks"][number]) =>
  one?.blanks.some((blank) => blank.id === id && blank.ask === ask) ?? false;

/**
 * The answers after a press. One stays only where its question is the same: under another question it
 * would be something that the person never said. A question that comes back brings its old answer.
 */
export function answersAfter(
  { workflow: now, values }: Filled,
  after: Workflow,
  done: ProposalRecord["done"],
): Values {
  const entries = after.blanks.flatMap((blank) => {
    const old = done !== null && asks(done.before, blank) ? done.values[blank.id] : undefined;
    const value = asks(now, blank) ? values[blank.id] : old;
    return value === undefined ? [] : [[blank.id, value] as const];
  });
  return Object.fromEntries(entries);
}

/** A sentence for each answer of the person that the work has now, and not after the change. */
export const lostAnswers = (now: Filled, after: Filled): readonly string[] =>
  (now.workflow?.blanks ?? []).flatMap((blank) => {
    const answer = (now.values[blank.id] ?? "").trim();
    if (answer === "" || asks(after.workflow, blank)) return [];
    return [`Your answer ${quoted(answer)} to ${quoted(blank.ask)} is not kept.`];
  });
