// What the person typed for a work before a run of it starts: all of it in its order, or `null`.
import type { Step, Workflow } from "@combraton/drawing";
import * as Equal from "effect/Equal";

import type { WorkRecord, Written } from "./records.ts";

type Filled = Pick<WorkRecord, "workflow" | "values">;
type Work = Filled & Pick<WorkRecord, "goal" | "written">;

/** The answers in the blanks of a drawing. The first one is the goal when they typed no other. */
const answersIn = ({ goal, workflow, values }: Omit<Work, "written">): readonly Written[] =>
  (workflow?.blanks ?? []).flatMap(({ id, ask }, place) => {
    const text = (values[id] ?? "").trim();
    if (text === "") return [];
    return [{ blank: id, text, ...(goal === "" && place === 0 ? {} : { asked: ask }) }];
  });

/** The goal, and the blanks of a template that were filled on the start page. */
export const writtenAtStart = (work: Omit<Work, "written">): readonly Written[] => [
  ...(work.goal === "" ? [] : [{ text: work.goal }]),
  ...answersIn(work),
];

/** A drawing without that which can take back nothing: who does a step, and the place of its card. */
const bare = ({ steps, ...rest }: Workflow) => {
  const all = steps.map((step): Omit<Step, "after"> => {
    const { after: _place, ...card } = step;
    if (!("agent" in card)) return card;
    const { agent: _agent, model: _model, ...work } = card;
    return work;
  });
  return { ...rest, steps: all.toSorted((a, b) => (a.id < b.id ? -1 : 1)) };
};

/**
 * The same after an edit by hand. An answer that is new is the latest that they wrote. With any other
 * edit they can take back the goal, or what they had asked for in words, so then nothing is known. The
 * same goes for each edit of a drawing that was changed in words: it can be "Go back".
 */
export function writtenAfter(
  { goal, written, workflow, values }: Work,
  after: Filled & { readonly workflow: Workflow },
): readonly Written[] | null {
  if (written === null) return null;
  if (!Equal.equals(workflow, after.workflow)) {
    const typed = written.filter(({ blank }) => blank === undefined);
    const askedInWords = typed.length > (goal === "" ? 0 : 1);
    const isHarmless = workflow !== null && Equal.equals(bare(workflow), bare(after.workflow));
    if (askedInWords || !isHarmless) return null;
  }
  if (Equal.equals(values, after.values)) return written;
  const answers = answersIn({ ...after, goal });
  const blanks = after.workflow.blanks.map(({ id }) => id);
  const isSame = (one: Written) =>
    answers.some(({ blank, text }) => blank === one.blank && text === one.text);
  // An agent can take a blank out of the drawing. What was typed there was written all the same.
  const stay = written.filter(
    (one) => one.blank === undefined || !blanks.includes(one.blank) || isSame(one),
  );
  return [...stay, ...answers.filter((one) => !stay.some(({ blank }) => blank === one.blank))];
}
