// The texts that a person types in a drawing, one by one.
import type { Step } from "@combraton/drawing";

import type { Drawing } from "./bring-together.ts";

// The same text of another drawing.
type At = (drawing: Drawing) => string | undefined;
type Change = (text: string, at: At) => string;

const textKeys = ["name", "brief", "command", "question"];

function textIn(step: Step | undefined, key: string) {
  const value = step ? new Map<string, unknown>(Object.entries(step)).get(key) : undefined;
  return typeof value === "string" ? value : undefined;
}

function mapStep(step: Step, change: Change): Step {
  const next: Step = { ...step };
  for (const key of textKeys) {
    const text = textIn(step, key);
    if (text === undefined) continue;
    const at: At = ({ workflow }) =>
      textIn(
        workflow.steps.find(({ id }) => id === step.id),
        key,
      );
    Object.assign(next, { [key]: change(text, at) });
  }
  return next;
}

// The drawing with each text replaced by what `change` makes of it.
function mapTexts(drawing: Drawing, change: Change): Drawing {
  const { workflow, values } = drawing;
  const head = (key: "name" | "summary") => change(workflow[key], (other) => other.workflow[key]);
  const answers = workflow.blanks.flatMap(({ id }) => {
    const next = change(values[id] ?? "", (other) => other.values[id] ?? "");
    return values[id] === undefined && next === "" ? [] : [[id, next]];
  });
  const steps = workflow.steps.map((step) => mapStep(step, change));
  return {
    workflow: { ...workflow, name: head("name"), summary: head("summary"), steps },
    values: { ...values, ...Object.fromEntries(answers) },
  };
}

// In place of a text that is being typed: it is equal to nothing that anyone writes.
const beingTyped = "\u0000";

/** `after`, with the text that the last letter changed made into one that nobody has. */
export const blurred = (before: Drawing, after: Drawing) =>
  mapTexts(after, (text, at) => (at(before) === text ? text : beingTyped));

/** `base`, with each text of theirs that we sent ourselves and got no answer to. */
export const heard = (base: Drawing, theirs: Drawing, sent: readonly Drawing[]) =>
  mapTexts(base, (text, at) => {
    const one = at(theirs);
    return one !== undefined && sent.some((drawing) => at(drawing) === one) ? one : text;
  });
