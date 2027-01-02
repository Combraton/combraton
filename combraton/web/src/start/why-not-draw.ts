import { modelName } from "@combraton/drawing";
import { CallError, type StartFrom } from "@combraton/drawing/views";

import type { ReadyAgent } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";

/** What Send would give to the server, and whether the draft holds more than that. */
export interface Goal {
  readonly goal: string;
  /** `false` when files or other parts are attached. `createWork` has no field for them. */
  readonly onlyText: boolean;
}

const problem = (message: string, nextAction: string) =>
  new CallError({ reason: "wrongInput", message, nextAction });

/** Why the chosen agent or model cannot draw now, or `null`. No other draws in its place unasked. */
export function whyAgentCannot(
  from: StartFrom | null,
  agents: readonly ReadyAgent[],
): CallError | null {
  if (from?.kind !== "agent") return null;
  const ready = agents.find(({ agent }) => agent === from.agent);
  if (!ready) return problem(`${agentNames[from.agent]} is not ready.`, "Choose another agent.");
  const { model } = from;
  // An empty list is not known yet, and neither is the rest of an incomplete one.
  if (model === null || ready.models.length === 0 || ready.modelsIncomplete) return null;
  if (ready.models.some((one) => one.model === model)) return null;
  return problem(
    `${modelName(model, ready.models)} is not offered any more.`,
    "Choose another model.",
  );
}

/** Why this goal is not sent, or `null` when it can go. Nothing is ever left out in silence. */
export function whyNotDraw({
  goal,
  onlyText,
  from,
}: Goal & { readonly from: StartFrom | null }): CallError | null {
  if (!onlyText) {
    return problem(
      "A workflow can only take text for now.",
      "Remove what you attached, or choose One agent.",
    );
  }
  if (from === null) {
    return problem("No agent is ready to draw.", "Sign in to one in the settings.");
  }
  if (goal === "" && from.kind === "agent") {
    return problem("There is no goal yet.", "Write what you want to reach, or choose a template.");
  }
  return null;
}
