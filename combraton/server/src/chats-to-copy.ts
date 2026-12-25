// Which agents of a second path go on in a copy of a chat of the first one.
import type { AgentStep, Step, Workflow } from "@combraton/drawing";
import type { BranchKind } from "@combraton/drawing/views";
import type { RunInput } from "@combraton/runner";

import type { First } from "./branch.ts";
import { stepOf } from "./progress.ts";

const isAgentStep = (step: Step | undefined): step is AgentStep => step?.kind === "agent";

/** The agents that go on in a copy of a chat of the first path. A review always looks anew. */
export const chatsToCopy = (
  { run, step, progress, events }: First,
  {
    workflow,
    kept,
    kind,
    given,
  }: {
    readonly kind: BranchKind;
    readonly workflow: Workflow;
    readonly kept: readonly string[];
    readonly given: RunInput["given"];
  },
): RunInput["continueChats"] => {
  // Without a saved place, the chat may hold what was said later. Then the results go as text.
  const pointOf = (stepId: string) => {
    const saved = events
      .map(({ event }) => event)
      .findLast((event) => event.type === "stepEnded" && event.stepId === stepId);
    if (saved?.type === "stepEnded") return saved.savePoint ?? undefined;
    const isTaken = run.plan.reused.some((one) => one.stepId === stepId);
    if (!isTaken) return undefined;
    return run.plan.continueChats.find((one) => one.stepId === stepId)?.from;
  };
  return workflow.steps.flatMap((one) => {
    const before = stepOf(progress, one.id);
    // A loop can send the work back to an agent whose result was taken over.
    if (kept.includes(one.id)) {
      const from = "agent" in one ? pointOf(one.id) : undefined;
      return from ? [{ stepId: one.id, from }] : [];
    }
    const goesOn =
      kind === "branch" && one.after.includes(step.id) && isAgentStep(one) && isAgentStep(step);
    if (goesOn && one.agent === step.agent) {
      const from = pointOf(step.id);
      return from ? [{ stepId: one.id, from }] : [];
    }
    // The chat before still has the parts that the person changed or left out. Only the step's own
    // words stand in no chat from before it.
    if (one.id === given?.stepId && given.changes.some(({ part }) => part !== "brief")) return [];
    const isSame = "agent" in one && before && "agent" in before && one.agent === before.agent;
    return isSame ? run.plan.continueChats.filter(({ stepId }) => stepId === one.id) : [];
  });
};
