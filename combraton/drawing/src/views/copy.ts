// "Copy with a new goal": a new draft with the steps of another piece of work, and its goal.
import * as Schema from "effect/Schema";

import { operate } from "./call.ts";

/** `seen` is the `version` of the drawing that the person looked at. */
const withGoal = { workId: Schema.String, seen: Schema.Int, goal: Schema.String };

/** The calls about a copy with a new goal. */
export const copyCalls = {
  /** A new draft with the same steps and the same answers in their blanks, and with another goal. */
  copyWork: operate(withGoal, Schema.Struct({ workId: Schema.String })),
  /**
   * Another goal for a copy that never ran, for example after a slip. The drawing gets another
   * `version` with it, so that nobody runs the copy with a goal that they did not see.
   */
  changeCopyGoal: operate(withGoal, Schema.Struct({})),
};
