import type { RunView } from "@combraton/drawing/views";

import { workerName } from "../parts/model-name.ts";

/**
 * Who did a step that a receipt names, with the model and the effort that the drawing says: "Codex,
 * GPT-6 Luna, effort Low". A receipt has only the names of steps, so `null` when two have the same.
 */
export function doneBy({ workflow }: Pick<RunView, "workflow">, name: string): string | null {
  const [step, ...others] = workflow.steps.filter((one) => one.name === name);
  if (step === undefined || others.length > 0 || !("agent" in step)) return null;
  return workerName(step);
}
