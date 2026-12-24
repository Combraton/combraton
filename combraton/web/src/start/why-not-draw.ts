import { CallError, type StartFrom } from "@combraton/drawing/views";

/** What Send would give to the server, and whether the draft holds more than that. */
export interface Goal {
  readonly goal: string;
  /** `false` when files or other parts are attached. `createWork` has no field for them. */
  readonly onlyText: boolean;
}

const problem = (message: string, nextAction: string) =>
  new CallError({ reason: "wrongInput", message, nextAction });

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
