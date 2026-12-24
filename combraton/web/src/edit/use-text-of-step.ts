import type { Step } from "@combraton/drawing";

import type { DrawingStore } from "./drawing-store.ts";
import { changeStep } from "./step-edits.ts";

/** Changes one field of one step. Letters typed in a row in it are undone together. */
export function useTextOfStep(store: DrawingStore, stepId: string) {
  return (field: string, typed: string, change: (step: Step) => Step) =>
    store.change((now) => ({ ...now, workflow: changeStep(now.workflow, stepId, change) }), {
      key: `${stepId} ${field}`,
      typed,
    });
}
