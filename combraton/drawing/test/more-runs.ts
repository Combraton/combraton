// What the calls about all runs of a piece of work send and get, for the test of the wire.
import type { CallAnswer, CallInput } from "../src/views/index.ts";
import { example } from "./examples.ts";
import { runResult } from "./run-result.ts";

type Names =
  | "copyWork"
  | "changeCopyGoal"
  | "listRuns"
  | "showRun"
  | "toRunAgain"
  | "runAgain"
  | "startPlaces"
  | "startFromStep";

const run = { runId: "run-1" };
const work = { workId: "work-1" };
const begunFrom = { runId: "run-0", stepId: "fix", number: 1 };
const oldRun = {
  number: 2,
  from: begunFrom,
  paths: [
    {
      ...run,
      path: "first",
      state: "ended",
      startedAt: "2026-12-24T10:00:00.000Z",
      endedAt: "2026-12-24T10:08:00.000Z",
      mergedAt: null,
      line: "“Tests”: 2 of 38 tests failed.",
      failedStep: "tests",
      changes: "notInYourFolder",
    },
  ],
} as const;
const next = { number: 3, version: 3, goal: "Mend it" };

/** One example for each of these calls. */
export const moreRuns: {
  readonly [Name in Names]: { readonly input: CallInput<Name>; readonly answer: CallAnswer<Name> };
} = {
  copyWork: { input: { ...work, seen: 3, goal: "Mend the other" }, answer: { workId: "work-2" } },
  changeCopyGoal: { input: { ...work, seen: 3, goal: "Mend the other" }, answer: {} },
  listRuns: { input: work, answer: { runs: [oldRun] } },
  showRun: { input: run, answer: { runs: [{ ...example.run, begunFrom }] } },
  toRunAgain: { input: work, answer: { ...next, last: oldRun, outside: runResult.files } },
  runAgain: { input: { ...work, seen: 3, number: 3 }, answer: run },
  startPlaces: {
    input: run,
    answer: {
      ...next,
      places: [
        { stepId: "plan", canStart: false, why: "It has no files.", nextAction: "Run it again." },
        {
          stepId: "fix",
          canStart: true,
          kept: ["plan"],
          again: ["fix"],
          filesFrom: "2026-12-24T10:00:00.000Z",
          saidLater: ["Look at the menu too."],
        },
      ],
      recommended: "fix",
    },
  },
  startFromStep: {
    input: { ...run, stepId: "fix", seen: 3, number: 3 },
    answer: { runId: "run-3" },
  },
};
