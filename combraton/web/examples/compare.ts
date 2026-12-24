// After the run: its receipt, and two paths beside each other.
import type { Comparison, Receipt } from "@combraton/drawing/views";

import type { Answers, Lane } from "./lane.ts";
import { pickupGoal, pickupWorkflow } from "./pickup.ts";
import { done, minute, notes, patch, runAt, step, work } from "./story.ts";

/** A second path that builds the queue again in another way, from the same plan. */
const secondPath = runAt("Finished. The notification tests passed.", [], {
  runId: "run-2",
  path: "second",
  state: "done",
  branchedFrom: {
    runId: "two-paths-run-1",
    stepId: "build",
    kind: "redo",
    note: "Try it without a new table.",
  },
  steps: pickupWorkflow.steps.map(({ id }, index) => step(id, "done", { reused: index < 4 })),
  startedAt: minute(35),
  endedAt: minute(52),
});

/** The receipt of the finished example. One agent does not report its cost. */
const receipt = (runId: string): Receipt => ({
  runId,
  asked: pickupGoal,
  done: [{ name: "Build the retry queue", line: "Added a retry queue, a table and 6 tests." }],
  proved: [{ name: "Notification tests", command: "npm test -- notify", line: "38 tests passed." }],
  notProved: ["Nobody opened the admin page in a browser."],
  decisions: notes,
  files: ["src/notify/queue.ts", "src/notify/send.ts"],
  cost: 1.24,
  costMissingFor: ["codex"],
  milliseconds: 1_860_000,
  mergedAt: null,
});

const path = { checksPassed: 1, checksFailed: 0, filesChanged: 6, milliseconds: 1_860_000 };

const changed = { how: "changed", patch } as const;

/** Both paths of the example with two paths. */
const comparison: Comparison = {
  sameUntil: "window",
  paths: [
    {
      ...path,
      runId: "two-paths-run-1",
      path: "first",
      approach: "A new table holds the messages that wait.",
      reviewRounds: 2,
      wentWrong: ["One test failed once."],
      cost: 1.24,
      notProved: ["The admin page"],
    },
    {
      ...path,
      runId: "two-paths-run-2",
      path: "second",
      approach: "The parcels table gets two more columns.",
      reviewRounds: 1,
      wentWrong: [],
      cost: null,
      notProved: [],
    },
  ],
  files: [
    { path: "src/notify/send.ts", first: changed, second: changed },
    { path: "src/notify/queue.ts", first: changed, second: null },
  ],
};

/** How the server answers after the run. */
export const compareAnswers = {
  branchFrom: () => Promise.resolve({ runId: "two-paths-run-2" }),
  compare: () => Promise.resolve(comparison),
  toMerge: () =>
    Promise.resolve({
      state: "seen",
      files: [{ path: "src/notify/send.ts", ...changed }],
      notProved: ["The admin page"],
    }),
  merge: () => Promise.resolve({ result: "notSeen" }),
  receipt: ({ runId }) => Promise.resolve(receipt(runId)),
} satisfies Answers;

/** The examples of finished runs. */
export const compare: Lane = {
  works: [work("done", { runs: [done] }), work("two-paths", { runs: [done, secondPath] })],
  pages: {},
  answers: {},
};
