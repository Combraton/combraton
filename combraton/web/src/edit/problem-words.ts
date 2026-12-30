import { called, type Problem, type Step } from "@combraton/drawing";

import { filled } from "../drawing/words.ts";
import type { Drawing } from "./drawing-store.ts";

const thisOne: Readonly<Record<Step["kind"], string>> = {
  agent: "This step",
  review: "This step",
  check: "This check",
  question: "This question",
};

/**
 * What is wrong, for a place that says itself which step it is about: "This step" stands there and not
 * its name once more. A sentence that names other steps too stays as it is.
 */
export function textAtStep(
  { stepId, text }: Problem,
  { workflow, values }: Pick<Drawing, "workflow" | "values">,
): string {
  const { steps } = workflow;
  const namesOf = (step: Step) => [
    called(step, workflow),
    // Some rules look at the drawing with the answers in it.
    called({ ...step, name: filled(step.name, workflow, values) }, workflow),
  ];
  const step = steps.find(({ id }) => id === stepId);
  const name = step && namesOf(step).find((one) => text.startsWith(`${one} `));
  if (!step || !name) return text;
  const rest = text.slice(name.length);
  const others = steps.filter((other) => other !== step).flatMap(namesOf);
  return others.some((other) => text.includes(other)) ? text : `${thisOne[step.kind]}${rest}`;
}
