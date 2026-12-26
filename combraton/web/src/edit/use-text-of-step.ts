import type { Step } from "@combraton/drawing";

import type { Changes } from "./store-state.ts";
import { changeStep } from "./step-edits.ts";

/** Changes one field of one step. Letters typed in a row in it are undone together. */
export function useTextOfStep(store: Changes, stepId: string) {
  return (field: string, change: (step: Step) => Step) =>
    store.change((now) => ({ ...now, workflow: changeStep(now.workflow, stepId, change) }), {
      key: `${stepId} ${field}`,
    });
}
