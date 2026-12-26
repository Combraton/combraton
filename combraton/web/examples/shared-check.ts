// Two paths that share a check and an answer, and whose review goes back to a step that both share.
import type { Step, Workflow } from "@combraton/drawing";
import type { RunView, StepView } from "@combraton/drawing/views";

import { firstRun, secondRun } from "./compare-data.ts";
import type { Lane } from "./lane.ts";
import { pickupWorkflow } from "./pickup.ts";
import { minute, step, work } from "./story.ts";

const known = (id: string, change: { readonly after: readonly string[] }): Step => {
  const found = pickupWorkflow.steps.find((one) => one.id === id);
  if (!found) throw new Error(`There is no step "${id}".`);
  return { ...found, ...change };
};

const workflow: Workflow = {
  ...pickupWorkflow,
  summary: "You choose, Codex builds, and the docs and the review come side by side.",
  steps: [
    known("window", { after: [] }),
    { ...known("tests", { after: ["window"] }), id: "lint", name: "Check the style" },
    known("build", { after: ["lint"] }),
    { ...known("read", { after: ["build"] }), id: "docs", name: "Write the docs" },
    known("review", { after: ["build"] }),
  ],
  loops: [{ from: "review", backTo: "build", max: 2 }],
};

const lines: Readonly<Record<string, string>> = {
  window: "You chose 6 hours.",
  lint: "Passed.",
  build: "Added a retry queue, a table and 6 tests.",
  docs: "Two pages tell how often we try.",
  review: "Approved. All three messages go through the queue.",
};

const done = (id: string, at: number, change: Partial<StepView> = {}): StepView => ({
  ...step(id, "done"),
  line: lines[id] ?? "",
  startedAt: minute(at),
  endedAt: minute(at + 2),
  proved: id === "lint",
  ...change,
});
const taken = { reused: true, proved: false, startedAt: null, endedAt: null } as const;
const ids = workflow.steps.map(({ id }) => id);
const loops: RunView["loops"] = [{ from: "review", backTo: "build", round: 1, rounds: 3 }];

const first: RunView = {
  ...firstRun,
  workflow,
  loops,
  steps: ids.map((id, index) => done(id, index * 3)),
};
const again = secondRun();
const second: RunView = {
  ...again,
  workflow,
  loops,
  branchedFrom: {
    runId: first.runId,
    stepId: "build",
    kind: "branch",
    note: "Make it 24 hours after all.",
  },
  steps: ids.map((id, index) => {
    if (id === "lint")
      return done(id, 0, { ...taken, line: "Passed on the first path, not run here." });
    return index < 3 ? done(id, 0, taken) : done(id, 40 + index * 3);
  }),
};

/** Two paths that share a check, which proves nothing for the new one. */
export const sharedCheck: Lane = {
  works: [work("paths-shared-check", { runs: [first, second] })],
  pages: {},
  answers: {},
};
