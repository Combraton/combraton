// The sentences about names, descriptions and the questions that a drawing asks before a run. They stand
// whole: the person reads them before they say yes to what somebody else wrote.
import { pairSteps } from "./change-words.ts";
import type { Blank, Workflow } from "./workflow.ts";

const whole = (text: string) => `“${text.replace(/\s+/gu, " ").trim()}”`;

const nameChanges = (before: Workflow, after: Workflow): readonly string[] => [
  ...(before.name === after.name ? [] : [`The drawing is now called ${whole(after.name)}.`]),
  ...(before.summary === after.summary
    ? []
    : [`The drawing now says about itself: ${whole(after.summary)}`]),
  ...(before.useWhen === after.useWhen
    ? []
    : [`The drawing is now for this: ${whole(after.useWhen)}`]),
  ...pairSteps(before, after).flatMap(([old, step]) =>
    old.name === step.name ? [] : [`${whole(old.name)} is now called ${whole(step.name)}.`],
  ),
];

function blankChange(old: Blank | undefined, blank: Blank): readonly string[] {
  if (old === undefined) return [`The drawing now asks you ${whole(blank.ask)}.`];
  if (old.ask !== blank.ask) {
    return [`The drawing now asks you ${whole(blank.ask)} instead of ${whole(old.ask)}.`];
  }
  if (old.example === blank.example) return [];
  return [`The example for ${whole(blank.ask)} is now ${whole(blank.example)}.`];
}

/** What is different in the texts over the drawing, in the names and in its questions before a run. */
export function describeTextChanges(before: Workflow, after: Workflow): readonly string[] {
  const find = (blanks: readonly Blank[], id: string) => blanks.find((blank) => blank.id === id);
  const gone = before.blanks.filter(({ id }) => find(after.blanks, id) === undefined);
  return [
    ...after.blanks.flatMap((blank) => blankChange(find(before.blanks, blank.id), blank)),
    ...gone.map(({ ask }) => `The drawing no longer asks you ${whole(ask)}.`),
    ...nameChanges(before, after),
  ];
}
