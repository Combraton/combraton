import type { Problem } from "./check.ts";
import { unseenIn, withoutUnseen } from "./unseen.ts";
import { quoted } from "./words.ts";
import type { Step, Workflow } from "./workflow.ts";

const blankInText = /\{\{\s{0,9}([\p{L}\p{N}_-]+)\s{0,9}\}\}/gu;
// `${{ secrets.KEY }}` and `style={{ color }}` are code.
const bracesInText = /(?<![$={])\{\{[^{}\n]{0,200}\}\}/g;

/** The ids of the blanks that a text uses. */
export const blanksIn = (text: string): readonly string[] =>
  [...text.matchAll(blankInText)].flatMap(([, id]) => id ?? []);

/** What stands between `{{` and `}}` in a text and can be no blank, such as `{{what to build}}`. */
export const notBlanksIn = (text: string): readonly string[] =>
  [...text.matchAll(bracesInText)].map(([all]) => all).filter((all) => blanksIn(all).length === 0);

const valueOf = (values: Readonly<Record<string, string>>, id: string): string | null => {
  const value = Object.hasOwn(values, id) ? values[id] : undefined;
  return value === undefined || value.trim() === "" ? null : value;
};

/**
 * Puts values into a text, once: a value that itself looks like a blank stays as it is. After about
 * `most` signs of values, the other blanks stay empty.
 */
export function fillText(
  text: string,
  values: Readonly<Record<string, string>>,
  most = Infinity,
): string {
  let length = 0;
  return text.replace(blankInText, (blank, id: string) => {
    const value = length > most ? null : valueOf(values, id);
    length += value?.length ?? 0;
    return value ?? blank;
  });
}

/** The same step with every text changed that a person or an agent reads, or a shell runs. */
export function changeStepTexts(step: Step, change: (text: string) => string): Step {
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

/** How many signs the answers add to the texts of the steps. */
export function filledLength(
  { steps }: Workflow,
  values: Readonly<Record<string, string>>,
): number {
  let length = 0;
  for (const step of steps) {
    changeStepTexts(step, (text) => {
      for (const id of blanksIn(text)) length += valueOf(values, id)?.length ?? 0;
      return text;
    });
  }
  return length;
}

/** One problem for every blank that has no answer yet, at the first step that needs it. */
export function emptyBlanks(
  workflow: Workflow,
  values: Readonly<Record<string, string>>,
): readonly Problem[] {
  const used = workflow.steps.map((step) => ({ stepId: step.id, ids: blanksOfStep(step) }));
  return workflow.blanks
    .filter(({ id }) => valueOf(values, id) === null)
    .map(({ id, ask }) => ({
      rule: 11,
      level: "mustFix",
      stepId: used.find(({ ids }) => ids.has(id))?.stepId ?? null,
      text: `This still needs your answer: ${ask.trim() === "" ? id : ask}`,
    }));
}

/**
 * Looks for signs that nobody can see in the person's answers. The problems name the question, and
 * `values` are the answers without such signs: what is hidden after that is hidden by the drawing.
 */
export function unseenInAnswers(
  { blanks, steps }: Workflow,
  answers: Readonly<Record<string, string>>,
): { readonly problems: readonly Problem[]; readonly values: Readonly<Record<string, string>> } {
  const problems: Problem[] = [];
  const values = { ...answers };
  const used = steps.map((step) => ({
    stepId: step.id,
    ids: blanksOfStep(step),
    inCommand: new Set(step.kind === "check" ? blanksIn(step.command) : []),
  }));
  for (const { id, ask } of blanks) {
    const value = valueOf(answers, id);
    if (value === null) continue;
    const inCommand = used.find((step) => step.inCommand.has(id));
    const kind = { anySpace: inCommand === undefined };
    const unseen = unseenIn(value, kind);
    if (unseen === null) continue;
    values[id] = withoutUnseen(value, kind);
    const step = inCommand ?? used.find(({ ids }) => ids.has(id));
    const question = quoted(ask.trim() === "" ? id : ask);
    problems.push({
      rule: 18,
      level: "mustFix",
      stepId: step?.stepId ?? null,
      text: `Your answer to ${question} has a sign that nobody can see: ${unseen.where}. ${unseen.instead}`,
    });
  }
  return { problems, values };
}
