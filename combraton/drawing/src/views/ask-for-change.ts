// A person asks an agent to change their drawing, or to write what is missing in one step of it.
import * as Schema from "effect/Schema";

import { Step } from "../workflow.ts";
import { operate } from "./call.ts";

const text = Schema.String;
const nothing = Schema.Struct({});

/** The one step in which an agent writes the missing words. The rest can be changed meanwhile. */
export const StepWriting = Schema.Struct({
  stepId: text,
  /** The step at the moment of the press. */
  before: Step,
  /** The step with the words of the agent. Missing until it has written them. */
  after: Schema.optionalKey(Step),
  /** Whether all of them are in the drawing. Where the person wrote in the same field, theirs stay. */
  isIn: Schema.optionalKey(Schema.Boolean),
  /** Why it wrote nothing, in a sentence or two. */
  trouble: Schema.optionalKey(text),
});
export type StepWriting = typeof StepWriting.Type;

/** The calls about it. */
export const askForChangeCalls = {
  /**
   * Lets an agent change the drawing as `words` say. With `mends` it only writes what is missing in that
   * one step, and `words` does not count.
   */
  askForChange: operate(
    {
      workId: text,
      words: text,
      mends: Schema.optionalKey(Schema.Struct({ stepId: text })),
    },
    nothing,
  ),
  /**
   * Stops the agent that draws. A drawing that was there before stays. What an agent wrote into one step
   * waits for the person no longer: they have decided.
   */
  stopDrawing: operate(
    {
      workId: text,
      /**
       * What `drawnBy` says on their page. When the agent is through since then, or another one is at
       * work, nothing is stopped and nothing is decided. Missing, it means whatever goes on.
       */
      seen: Schema.optionalKey(Schema.Struct({ startedAt: text, isDrawing: Schema.Boolean })),
    },
    nothing,
  ),
};
