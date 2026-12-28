import type { RunView } from "@combraton/drawing/views";

import { workerName } from "../parts/model-name.ts";

/**
 * Who did a step that a receipt names, with the model and the effort that its agent got: "Codex, GPT-6
 * Luna, effort Low". Only the agent for a run from before the app kept them. A receipt has only the
 * names of steps, so `null` when two have the same.
 */
export function doneBy(
  { workflow, steps }: Pick<RunView, "workflow" | "steps">,
  name: string,
): string | null {
  const [step, ...others] = workflow.steps.filter((one) => one.name === name);
  if (step === undefined || others.length > 0 || !("agent" in step)) return null;
  const got = steps.find(({ stepId }) => stepId === step.id)?.worksWith;
  return workerName({ agent: step.agent, ...got });
}
