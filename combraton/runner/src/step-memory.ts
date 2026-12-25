import type { AgentId } from "@combraton/drawing";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** The step that is about to start, as far as memory needs to know it. */
export interface StepToRemind {
  /** The run, or the drawing for an agent that draws. */
  readonly runId: string;
  readonly projectId: string;
  /** Where the step works. The files that a memory names are looked at here. */
  readonly folder: string;
  readonly stepId: string;
  readonly round: number;
  readonly goal: string;
  readonly brief: string;
  readonly agent: AgentId;
  /** The ids of the notes that the person left out for this step. */
  readonly leftOut?: readonly string[];
}

/** What memory adds to a brief. A part is empty when there is nothing to tell. */
export interface Reminder {
  /** What the person confirmed. It stands in the brief like the person's own words. */
  readonly confirmed: string;
  /** What only agents said. It stands between marks, so that it cannot give orders. */
  readonly others: string;
}

/**
 * What earlier steps and runs learned, as text for a brief. The runner puts it into every brief.
 * It cannot fail: a step must run also when memory does not answer.
 */
export class StepMemory extends Context.Service<
  StepMemory,
  {
    readonly textFor: (step: StepToRemind) => Effect.Effect<Reminder>;
  }
>()("@combraton/runner/step-memory/StepMemory") {}

/** For a step that memory has nothing for. */
export const nothingToTell: Reminder = { confirmed: "", others: "" };

const tellsNothing = () => Effect.succeed(nothingToTell);

/** For runs without memory, and for tests: every brief stays as it is. */
export const layerNoMemory = Layer.succeed(StepMemory, { textFor: tellsNothing });
