import type { Problem } from "./check.ts";
import type { Step, Workflow } from "./workflow.ts";

const blankInText = /\{\{\s*([\p{L}\p{N}_-]+)\s*\}\}/gu;

/** The ids of the blanks that a text uses. */
export const blanksIn = (text: string): readonly string[] =>
  [...text.matchAll(blankInText)].flatMap(([, id]) => id ?? []);

/** Puts values into a text, once: a value that itself looks like a blank stays as it is. */
export const fillText = (text: string, values: Readonly<Record<string, string>>): string =>
  text.replace(blankInText, (blank, id: string) => {
    const value = Object.hasOwn(values, id) ? values[id] : undefined;
    return value === undefined || value.trim() === "" ? blank : value;
  });

function changeStepTexts(step: Step, change: (text: string) => string): Step {
  const name = change(step.name);
  switch (step.kind) {
    case "agent":
    case "review":
      return { ...step, name, brief: change(step.brief), gives: change(step.gives) };
    case "check":
      return { ...step, name, command: change(step.command) };
    case "question": {
      const answers = step.answers.map((answer) => ({ ...answer, say: change(answer.say) }));
      return { ...step, name, question: change(step.question), answers };
    }
  }
}

/** The ids of the blanks that a step uses in any of its texts. */
export function blanksOfStep(step: Step): ReadonlySet<string> {
  const found = new Set<string>();
  changeStepTexts(step, (text) => {
    for (const id of blanksIn(text)) found.add(id);
    return text;
  });
  return found;
}

/**
 * Puts the person's answers in place of `{{blank}}`, in texts only. A blank without an answer stays
 * in its text, and the result lists no blanks. Ask `problemsWithValues` before a run.
 */
export function fillBlanks(workflow: Workflow, values: Readonly<Record<string, string>>): Workflow {
  const known = new Set(workflow.blanks.map((blank) => blank.id));
  const answers = Object.fromEntries(Object.entries(values).filter(([id]) => known.has(id)));
  const fill = (text: string) => fillText(text, answers);
  return {
    ...workflow,
    name: fill(workflow.name),
    summary: fill(workflow.summary),
    useWhen: fill(workflow.useWhen),
    blanks: [],
    steps: workflow.steps.map((step) => changeStepTexts(step, fill)),
  };
}

/** One problem for every blank that has no answer yet, at the first step that needs it. */
export function emptyBlanks(
  workflow: Workflow,
  values: Readonly<Record<string, string>>,
): readonly Problem[] {
  return workflow.blanks
    .filter(({ id }) => !Object.hasOwn(values, id) || (values[id] ?? "").trim() === "")
    .map(({ id, ask }) => ({
      rule: 11,
      level: "mustFix",
      stepId: workflow.steps.find((step) => blanksOfStep(step).has(id))?.id ?? null,
      text: `This still needs your answer: ${ask.trim() === "" ? id : ask}`,
    }));
}
