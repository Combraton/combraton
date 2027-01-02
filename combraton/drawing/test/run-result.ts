// The answer of the call for the result of a run, beside `examples.ts`.
import type { RunResult } from "../src/views/index.ts";

/** What came out of that run, with a file that lies elsewhere. */
export const runResult: RunResult = {
  runId: "run-1",
  answer: {
    stepId: "fix",
    name: "Mend it",
    agent: "codex",
    line: "Wrote the plan",
    said: "| Day | Plan |",
    reused: false,
  },
  files: [
    {
      path: "~/plan.md",
      what: "the plan",
      stepId: "fix",
      name: "Mend it",
      state: "there",
      opens: "/home/a/plan.md",
      kind: "file",
      size: 14,
      changedAt: "2026-12-24T10:08:00.000Z",
      changedSinceStart: true,
    },
  ],
  open: ["No command checked this work."],
};
