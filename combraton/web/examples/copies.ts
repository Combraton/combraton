// A draft that was copied from finished work, for another goal. Nothing of it was changed yet.
import type { Workflow } from "@combraton/drawing";

import type { Lane } from "./lane.ts";
import { pickupWorkflow } from "./pickup.ts";
import { done, work } from "./story.ts";

const workflow: Workflow = {
  ...pickupWorkflow,
  blanks: [{ id: "folder", ask: "Which folder may be read?", example: "src/orders" }],
  steps: pickupWorkflow.steps.map((step) =>
    step.id === "read" && step.kind === "agent"
      ? { ...step, brief: `${step.brief} Read only {{folder}}.` }
      : step,
  ),
};
const values = { folder: "src/notify" };

/** The example of the work and of its copy. */
export const copies: Lane = {
  works: [
    work("copied", { workflow, values, runs: [done] }),
    work("copy", {
      goal: "Some refunds are paid out late. Find out why, and mend it.",
      origin: { kind: "person", copyOf: "copied" },
      workflow: { ...workflow, name: `Copy of ${workflow.name}` },
      values,
    }),
  ],
  pages: {},
  answers: {},
};
