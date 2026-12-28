// What came out of the runs in the examples: the last answer, and files outside of the project's folder.
import type { Receipt, RunResult, ToldFileView } from "@combraton/drawing/views";

import { minute } from "./story.ts";

const told = (path: string, what: string): ToldFileView => ({
  path,
  what,
  stepId: "build",
  name: "Build the retry queue",
  state: "gone",
  opens: null,
  kind: null,
  size: null,
  changedAt: null,
  changedSinceStart: null,
});

/** The result of a finished run in the examples, with what its receipt says is open. */
export const resultFrom = ({ notProved }: Receipt, runId: string): RunResult => ({
  runId,
  answer: {
    stepId: "build",
    name: "Build the retry queue",
    agent: "codex",
    line: "Added a retry queue, a table and 6 tests.",
    said: "A message that fails is sent again for 6 hours.\n\n| Message | Tries |\n| --- | --- |\n| Pickup | 6 |\n| Delay | 6 |",
    reused: false,
  },
  files: [
    {
      ...told("~/Documents/retry-plan.md", "the plan for the shop"),
      state: "there",
      opens: "/home/ana/Documents/retry-plan.md",
      kind: "file",
      size: 4_120,
      changedAt: minute(12),
      changedSinceStart: true,
    },
    told("/var/log/pickup/old.csv", "failed messages of last week"),
  ],
  open: notProved,
});
