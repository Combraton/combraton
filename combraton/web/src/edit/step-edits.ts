// The changes a person makes to a drawing by hand. Each gives a new drawing and changes nothing else.
import {
  type AgentId,
  checkWorkflow,
  fillText,
  fixProblem,
  type Step,
  type Workflow,
} from "@combraton/drawing";

/** The kinds of step a person can add. */
export type StepKind = Step["kind"];

/** The drawing with one step changed. A step that is gone meanwhile changes nothing. */
export const changeStep = (
  workflow: Workflow,
  stepId: string,
  change: (step: Step) => Step,
): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) => (step.id === stepId ? change(step) : step)),
});

/** The first of "Name", "Name 2", "Name 3" that no step has yet. */
export function firstFree(wish: string, taken: (wish: string) => boolean, joint: string): string {
  let next = wish;
  for (let number = 2; taken(next); number += 1) next = `${wish}${joint}${number}`;
  return next;
}

function newStep(
  { steps }: Workflow,
  previous: Step,
  kind: StepKind,
  agents: readonly AgentId[],
): Step {
  const id = firstFree(kind, (wish) => steps.some((step) => step.id === wish), "_");
  const named = (name: string) =>
    firstFree(
      name,
      (wish) => steps.some((step) => step.name.toLowerCase() === wish.toLowerCase()),
      " ",
    );
  const base = { id, after: [previous.id] };
  const worker = "agent" in previous ? previous.agent : undefined;
  const [first = "claude"] = agents;
  if (kind === "agent") {
    const agent = worker ?? first;
    return {
      ...base,
      kind,
      name: named("New step"),
      agent,
      files: "changes",
      brief: "",
      gives: "",
    };
  }
  if (kind === "review") {
    // Another agent than the one that did the work, when there is one.
    const agent = agents.find((one) => one !== worker) ?? first;
    const brief = `Look at what "${previous.name}" changed. Say what is wrong, what is missing and what you did not check.`;
    // The second one is not "Review the change 2".
    const usual = named("Review the change");
    const name = usual === "Review the change" ? usual : named("Second review");
    return { ...base, kind, name, agent, files: "reads", brief, gives: "reviewed change" };
  }
  if (kind === "check") return { ...base, kind, name: named("Run a command"), command: "" };
  const answers = [
    { say: "Yes, go on", then: "continue" as const },
    { say: "Stop here", then: "end" as const },
  ];
  const question = "Is this what you wanted?";
  return { ...base, kind, name: named("Ask you"), question, answers };
}

// A review of a step that changes files sends the work back to it, as a person expects of a review.
const loopOfReview = (previous: Step, added: Step): Workflow["loops"] =>
  added.kind === "review" && previous.kind === "agent" && previous.files === "changes"
    ? [{ from: added.id, backTo: previous.id, max: 2 }]
    : [];

/**
 * Puts a new step right after `afterId`: what waited for that one now waits for the new one.
 * `agents` are those that are ready. Gives the id of the new step.
 */
export function addStepAfter(
  workflow: Workflow,
  afterId: string,
  kind: StepKind,
  agents: readonly AgentId[],
): { readonly workflow: Workflow; readonly stepId: string | null } {
  const previous = workflow.steps.find((step) => step.id === afterId);
  if (!previous) return { workflow, stepId: null };
  const added = newStep(workflow, previous, kind, agents);
  const steps = workflow.steps.flatMap((step) => {
    const after = step.after.map((id) => (id === afterId ? added.id : id));
    const moved = { ...step, after };
    return step.id === afterId ? [moved, added] : [moved];
  });
  const loops = [...workflow.loops, ...loopOfReview(previous, added)];
  return { workflow: { ...workflow, steps, loops }, stepId: added.id };
}

// A blank that no step uses any more would keep the drawing from running.
function withoutUnusedBlanks(workflow: Workflow): Workflow {
  const unused = checkWorkflow(workflow, "person").problems.filter(({ rule }) => rule === 11);
  return unused.reduce((now, problem) => fixProblem(now, problem) ?? now, workflow);
}

/** Whether a step names a blank in any of its texts. */
export function usesBlank(step: Step, blankId: string): boolean {
  const written = JSON.stringify(step);
  // A blank is used where filling it in changes the text.
  return fillText(written, { [blankId]: "used" }) !== written;
}

/** What a step waits for, once the steps in `gone` are out: for those, what they waited for. */
export function through(
  after: readonly string[],
  gone: ReadonlyMap<string, readonly string[]>,
): string[] {
  const found = new Set<string>();
  const seen = new Set<string>();
  const follow = (id: string) => {
    const earlier = gone.get(id);
    if (!earlier) return void found.add(id);
    if (seen.has(id)) return;
    seen.add(id);
    earlier.forEach(follow);
  };
  after.forEach(follow);
  return [...found];
}

/** Takes a step out. What waited for it now waits for what it waited for, and its loops go. */
export function removeStep(workflow: Workflow, stepId: string): Workflow {
  const gone = workflow.steps.find((step) => step.id === stepId);
  if (!gone) return workflow;
  const out = new Map([[stepId, gone.after]]);
  const steps = workflow.steps
    .filter((step) => step !== gone)
    .map((step) =>
      step.after.includes(stepId) ? { ...step, after: through(step.after, out) } : step,
    );
  const loops = workflow.loops.filter(({ from, backTo }) => from !== stepId && backTo !== stepId);
  return withoutUnusedBlanks({ ...workflow, steps, loops });
}

/**
 * Swaps a step with the one it comes after. `null` when it is not clear which that is: it waits for
 * none or for several.
 */
export function moveEarlier(workflow: Workflow, stepId: string): Workflow | null {
  const step = workflow.steps.find(({ id }) => id === stepId);
  const [beforeId, ...more] = step?.after ?? [];
  const before = workflow.steps.find(({ id }) => id === beforeId);
  if (!step || !before || more.length > 0) return null;
  const steps = workflow.steps.map((other): Step => {
    if (other === step) return { ...before, after: [step.id] };
    if (other === before) return { ...step, after: before.after };
    const after = other.after.map((id) => (id === stepId ? before.id : id));
    return { ...other, after };
  });
  return { ...workflow, steps };
}

/** Swaps a step with the only one that waits for it. `null` when there is no single such step. */
export function moveLater(workflow: Workflow, stepId: string): Workflow | null {
  const [next, ...more] = workflow.steps.filter((step) => step.after.includes(stepId));
  return next && more.length === 0 ? moveEarlier(workflow, next.id) : null;
}

/** The steps that come after this one, however far. It cannot wait for them: that is a circle. */
export function laterSteps({ steps }: Workflow, stepId: string): ReadonlySet<string> {
  const found = new Set<string>();
  const open = [stepId];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    for (const step of steps) {
      if (!step.after.includes(next) || found.has(step.id)) continue;
      found.add(step.id);
      open.push(step.id);
    }
  }
  return found;
}

/** Sends the work from a review or a check back to an earlier step, at most `max` times. */
export const setLoop = (
  workflow: Workflow,
  from: string,
  backTo: string | null,
  max: number,
): Workflow => {
  const others = workflow.loops.filter((loop) => loop.from !== from);
  return { ...workflow, loops: backTo === null ? others : [...others, { from, backTo, max }] };
};
