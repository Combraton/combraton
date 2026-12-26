// The small safe edits that can mend a broken rule. Each gives a new drawing and changes nothing else.
import { canProve, isCheck, isWriter, type StepsBefore } from "./order.ts";
import type { AgentStep, Loop, Step, Workflow } from "./workflow.ts";
import { quoted } from "./words.ts";

const sameName = (one: string, other: string) =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

/** The first of "Name", "Name 2", "Name 3" that no step has yet. */
export function freeName({ steps }: Workflow, name: string): string {
  const taken = (wish: string) => steps.some((step) => sameName(step.name, wish));
  let wish = name;
  for (let number = 2; taken(wish); number += 1) wish = `${name} ${number}`;
  return wish;
}

/** The first of "id", "id_2", "id_3" that no step has yet. */
export function freeId({ steps }: Workflow, id: string): string {
  let wish = id;
  for (let number = 2; steps.some((step) => step.id === wish); number += 1)
    wish = `${id}_${number}`;
  return wish;
}

/** Puts a changed step in the place of the old one. */
export const replaceStep = (workflow: Workflow, step: Step, changed: Step): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((other) => (other === step ? changed : other)),
});

/** Gives a step whose name is taken a number: "Read the code 2". */
export const giveNumber = (workflow: Workflow, step: Step): Workflow =>
  replaceStep(workflow, step, { ...step, name: freeName(workflow, step.name.trim()) });

/** Removes the arrow from one step to another, or nothing: without any arrow, it would start first. */
export function removeArrow(workflow: Workflow, step: Step, from: string): Workflow | null {
  const after = step.after.filter((id) => id !== from);
  return after.length === 0 ? null : replaceStep(workflow, step, { ...step, after });
}

/** Lets a step wait for one more. */
export const waitFor = (workflow: Workflow, step: Step, from: string): Workflow =>
  replaceStep(workflow, step, { ...step, after: [...step.after, from] });

/** Takes out one loop. Its two steps stay as they are. */
export const removeLoop = (workflow: Workflow, loop: Loop): Workflow => ({
  ...workflow,
  loops: workflow.loops.filter((other) => other !== loop),
});

/** Sets how often a loop can send the work back. */
export const setLimit = (workflow: Workflow, loop: Loop, max: number): Workflow => ({
  ...workflow,
  loops: workflow.loops.map((other) => (other === loop ? { ...loop, max } : other)),
});

// Puts a new step between a step and everything that waited for it.
const insertAfter = (workflow: Workflow, step: Step, added: Step): Workflow => ({
  ...workflow,
  steps: workflow.steps.flatMap((other) => {
    const after = other.after.map((id) => (id === step.id ? added.id : id));
    const moved = other.after.includes(step.id) ? { ...other, after } : other;
    return other === step ? [moved, added] : [moved];
  }),
});

/** Runs a command that the drawing already has once more, right after a step. */
export function checkAgain(workflow: Workflow, step: Step): Workflow | null {
  const check = workflow.steps.find(canProve);
  if (check === undefined) return null;
  return insertAfter(workflow, step, {
    ...check,
    id: freeId(workflow, "check"),
    name: freeName(workflow, check.name),
    after: [step.id],
  });
}

/** Adds a review right after a step, by another agent of the drawing when there is one. */
export function reviewAfter(workflow: Workflow, step: AgentStep): Workflow {
  const agents = workflow.steps.flatMap((other) => ("agent" in other ? other.agent : []));
  const other = agents.find((agent) => agent !== step.agent);
  return insertAfter(workflow, step, {
    kind: "review",
    id: freeId(workflow, "review"),
    name: freeName(workflow, "Review the change"),
    agent: other ?? (step.agent === "claude" ? "codex" : "claude"),
    files: "reads",
    brief: `Look at what ${quoted(step.name)} changed. Say what is wrong, what is missing and what you did not check.`,
    gives: "reviewed change",
    after: [step.id],
  });
}

/** The last step in the row of changes that starts with this one, so that one review sees them all. */
export function lastChangeAfter(
  { steps }: Workflow,
  step: AgentStep,
  before: StepsBefore,
): AgentStep {
  const isLater = (one: Step, other: Step) => before.get(one.id)?.has(other.id) === true;
  return steps
    .filter((other): other is AgentStep => isWriter(other) && isLater(other, step))
    .reduce((last, other) => (isLater(other, last) ? other : last), step);
}

/** Puts a question to the person right before a step. */
export function askBefore(workflow: Workflow, step: Step): Workflow {
  const id = freeId(workflow, "ask");
  const what = isCheck(step) ? ` It runs: ${step.command}` : "";
  const question: Step = {
    kind: "question",
    id,
    name: freeName(workflow, "Ask you first"),
    question: `May ${quoted(step.name)} start now?${what}`,
    answers: [
      { say: "Yes, go on", then: "continue" },
      { say: "Stop here", then: "end" },
    ],
    after: step.after,
  };
  return {
    ...workflow,
    steps: workflow.steps.flatMap((other) =>
      other === step ? [question, { ...step, after: [id] }] : [other],
    ),
  };
}
