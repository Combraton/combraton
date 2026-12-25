// The changes a person makes to the blanks of a template. Each gives a new drawing.
import { type Blank, changeStepTexts, fillText, type Workflow } from "@combraton/drawing";

import { firstFree } from "../edit/step-edits.ts";

// Every text in which a blank can stand.
const everywhere = (workflow: Workflow, change: (text: string) => string): Workflow => ({
  ...workflow,
  name: change(workflow.name),
  summary: change(workflow.summary),
  useWhen: change(workflow.useWhen),
  steps: workflow.steps.map((step) => changeStepTexts(step, change)),
});

const isTaken = ({ blanks }: Workflow, key: string) => blanks.some(({ id }) => id === key);

/** How a blank is written in the texts of a drawing. */
export const written = (key: string) => `{{${key}}}`;

/** Whether any text of the drawing names this blank. */
export function isUsed(workflow: Workflow, key: string): boolean {
  let found = false;
  everywhere(workflow, (text) => {
    found ||= fillText(text, { [key]: "used" }) !== text;
    return text;
  });
  return found;
}

/** The drawing with one more blank, and its key. No text names it yet. */
export function addBlank(workflow: Workflow): {
  readonly workflow: Workflow;
  readonly key: string;
} {
  const key = firstFree("blank", (wish) => isTaken(workflow, wish), "_");
  const blank: Blank = { id: key, ask: "", example: "" };
  return { workflow: { ...workflow, blanks: [...workflow.blanks, blank] }, key };
}

/** The drawing with other words for one blank. */
export const describeBlank = (
  workflow: Workflow,
  key: string,
  words: Partial<Pick<Blank, "ask" | "example">>,
): Workflow => ({
  ...workflow,
  blanks: workflow.blanks.map((blank) => (blank.id === key ? { ...blank, ...words } : blank)),
});

/** Why a blank cannot have this key, or `null`. */
export function whyNotKey(workflow: Workflow, key: string, next: string): string | null {
  if (next === key) return null;
  if (!/^[\p{L}\p{N}_-]+$/u.test(next)) return 'Use letters, numbers, "_" and "-", and no space.';
  return isTaken(workflow, next) ? "Another blank has this key already." : null;
}

/** The drawing with another key for one blank, also in every text that names it. */
export function renameBlank(workflow: Workflow, key: string, next: string): Workflow {
  if (whyNotKey(workflow, key, next) !== null) return workflow;
  const renamed = everywhere(workflow, (text) => fillText(text, { [key]: written(next) }));
  const blanks = workflow.blanks.map((one) => (one.id === key ? { ...one, id: next } : one));
  return { ...renamed, blanks };
}

/** The drawing without one blank. Its example takes its place in the texts, so that they still read. */
export function removeBlank(workflow: Workflow, key: string): Workflow {
  const example = workflow.blanks.find(({ id }) => id === key)?.example ?? "";
  const without = everywhere(workflow, (text) => fillText(text, { [key]: example }));
  return { ...without, blanks: workflow.blanks.filter(({ id }) => id !== key) };
}
