// The card of the chat that a piece of work began in. It stands in front of the drawing and never runs.
import { freeId, freeName, replaceStep } from "./mend.ts";
import type { AgentId, AgentStep, Step, Workflow } from "./workflow.ts";

// The card is known by this text, also in drawings that were saved long ago. So it never changes.
const BRIEF = "The chat that this work began in. It is done already, and nobody runs it again.";

/** Whether this step is the chat that the work began in, and no work for an agent. */
export const isChatCard = (step: Step): step is AgentStep =>
  step.kind === "agent" && step.brief === BRIEF;

const putInFront = (workflow: Workflow, card: AgentStep): Workflow => ({
  ...workflow,
  steps: [
    card,
    ...workflow.steps.map((step) => (step.after.length > 0 ? step : { ...step, after: [card.id] })),
  ],
});

/**
 * The drawing with a card for the chat, and every step that waited for nothing waits for it. `agent`
 * is the one of the chat, or `null` when no drawing can use it. Then the card borrows another one.
 */
export function withChatInFront(workflow: Workflow, agent: AgentId | null): Workflow {
  const [other] = workflow.steps.flatMap((step) => ("agent" in step ? step.agent : []));
  return putInFront(workflow, {
    kind: "agent",
    id: freeId(workflow, "your_chat"),
    name: freeName(workflow, "Your chat"),
    agent: agent ?? other ?? "claude",
    files: "reads",
    brief: BRIEF,
    gives: "what was said",
    after: [],
  });
}

/**
 * A changed drawing in which the card of the chat is still that card. Only its name and its place can
 * be different: nobody works on it, so nothing else about it can be changed.
 */
export function restoreChatCard(before: Workflow, changed: Workflow): Workflow {
  const card = before.steps.find(isChatCard);
  const same = changed.steps.find(({ id }) => id === card?.id);
  if (card === undefined || same === undefined) return changed;
  return replaceStep(changed, same, { ...card, name: same.name, after: same.after });
}

/**
 * A drawing that an agent changed, with the card of the chat as it was `before`. When the agent left
 * it out, it stands in front again. When there was none, the person took it out, and it stays out.
 */
export function keepChatCard(before: Workflow, changed: Workflow): Workflow {
  const card = before.steps.find(isChatCard);
  if (card === undefined || changed.steps.some(({ id }) => id === card.id)) {
    return restoreChatCard(before, changed);
  }
  return putInFront(changed, { ...card, name: freeName(changed, card.name), after: [] });
}

// Who waits for `step` also waits for what it waits for itself.
const waitPast =
  ({ steps }: Workflow, step: Step, stays: boolean) =>
  (other: Step): Step => {
    if (!other.after.includes(step.id)) return other;
    const earlier = stays ? [step.id, ...step.after] : step.after;
    const after = other.after.flatMap((id) => (id === step.id ? earlier : [id]));
    return { ...other, after: steps.map(({ id }) => id).filter((id) => after.includes(id)) };
  };

/**
 * The drawing with a step that is done before anything starts. When it stood in the middle, the
 * steps after it must not start too early, and no loop may do it again.
 */
export function doneFirst(workflow: Workflow, stepId: string): Workflow {
  const done = workflow.steps.find(({ id }) => id === stepId);
  if (done === undefined || done.after.length === 0) return workflow;
  const steps = workflow.steps.map(waitPast(workflow, done, true));
  return {
    ...workflow,
    steps: steps.map((step) => (step === done ? { ...done, after: [] } : step)),
  };
}

/**
 * The drawing without the card, for a template: other work begins in another chat, or in none. A file
 * from outside can hold more than one, and nobody may run any of them.
 */
export function withoutChatCard(workflow: Workflow): Workflow {
  const card = workflow.steps.find(isChatCard);
  if (card === undefined) return workflow;
  const steps = workflow.steps.filter((step) => step !== card);
  return withoutChatCard({ ...workflow, steps: steps.map(waitPast(workflow, card, false)) });
}
