import type { AgentId } from "@combraton/drawing";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** The step that is about to start, as far as memory needs to know it. */
export interface StepToRemind {
  readonly runId: string;
  readonly stepId: string;
  readonly round: number;
  readonly goal: string;
  readonly brief: string;
  readonly agent: AgentId;
}

/**
 * What earlier steps and runs learned, as text for a brief. The runner puts it into every brief.
 * It cannot fail: a step must run also when memory does not answer.
 */
export class StepMemory extends Context.Service<
  StepMemory,
  {
    /** An empty text means that there is nothing to tell. */
    readonly textFor: (step: StepToRemind) => Effect.Effect<string>;
  }
>()("@combraton/runner/step-memory/StepMemory") {}

const nothingToTell = () => Effect.succeed("");

/** For runs without memory, and for tests: every brief stays as it is. */
export const layerNoMemory = Layer.succeed(StepMemory, { textFor: nothingToTell });
