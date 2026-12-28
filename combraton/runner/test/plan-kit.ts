// How the tests change the drawing of a run.
import type { Loop, Step } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import { DrawingRuns, type NewPlan, type RunEvent, type RunInput } from "../src/index.ts";
import { readHistory } from "../src/history.ts";
import { numbered } from "./drawings.ts";

type How = Partial<Pick<NewPlan, "words" | "proposedBy" | "basedOn">> & {
  readonly loops?: readonly Loop[];
};

/** The run with other steps in its drawing. */
export const drawingOf = (
  { workflow }: Pick<RunInput, "workflow">,
  steps: readonly Step[],
  loops = workflow.loops,
) => ({ ...workflow, steps, loops });

/** Gives a run these steps, changed from its first drawing if the test names no other one. */
export const change = (input: RunInput, steps: readonly Step[], how: How = {}) => {
  const { words = "", proposedBy = "person", basedOn = 0, loops } = how;
  const workflow = drawingOf(input, steps, loops);
  return Effect.flatMap(DrawingRuns, (runs) =>
    runs.changePlan({ input, workflow, words, proposedBy, basedOn }),
  );
};

/** The sentence with which a change was refused. */
export const refusal = <A, E extends { readonly message: string }, R>(
  effect: Effect.Effect<A, E, R>,
) => Effect.map(Effect.flip(effect), ({ message }) => message);

/** The event of a changed drawing, for tests that save the events themselves. */
export const changed = (
  type: "planChanged" | "wentOn",
  input: RunInput,
  steps: readonly Step[],
  words = "",
  loops: readonly Loop[] = input.workflow.loops,
): RunEvent => ({ type, workflow: drawingOf(input, steps, loops), words, proposedBy: "person" });

/** What the runner reads from these events, saved one after the other. */
export const historyOf = (input: RunInput, ...events: readonly RunEvent[]) =>
  readHistory(input, numbered(events));
