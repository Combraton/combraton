// Work that ran more than once: one run at work now, and four older ones that ended in four ways.
import type { ChangesNow, RunInList, RunView } from "@combraton/drawing/views";

import type { Answers, Lane } from "./lane.ts";
import { results } from "./results.ts";
import { runAt, step, work } from "./story.ts";
import { inList, placesIn } from "./told-of-runs.ts";

const day = (date: number, time: string) => `2026-12-${date}T${time}:00.000Z`;

const working = runAt("“Build the retry queue” is working", [
  step("build", "working", { line: "Writing src/notify/queue.ts" }),
]);
const now = work("runs", { runs: [{ ...working, runId: "run-5", startedAt: day(24, "10:00") }] });

const older = (number: number, run: RunView, from: string, to: string): RunView => ({
  ...run,
  runId: `runs-run-${number}`,
  workId: "runs",
  startedAt: from,
  endedAt: to,
});
const done = { state: "done" } as const;
const ended = { state: "ended" } as const;

const finished = older(
  4,
  runAt("Finished. “Notification tests” passed.", [step("build", "done"), step("tests", "done")], {
    ...done,
    mergedAt: day(24, "08:12"),
  }),
  day(24, "07:31"),
  day(24, "08:02"),
);
const failed = older(
  3,
  runAt(
    "You ended this run.",
    [
      step("build", "done", { changedFiles: 3 }),
      step("review", "done"),
      step("tests", "failed", { line: "“Notification tests” failed with exit code 1." }),
    ],
    ended,
  ),
  day(23, "09:00"),
  day(23, "09:32"),
);
const stopped = older(
  2,
  runAt(
    "You ended it while “Build the retry queue” was at work.",
    [step("build", "stopped", { line: "Stopped." })],
    ended,
  ),
  day(18, "16:40"),
  day(18, "17:10"),
);
const first = older(
  1,
  runAt("Finished. No file was changed.", [step("build", "done", { changedFiles: 0 })], done),
  day(18, "09:00"),
  day(18, "09:20"),
);

const entry = (
  run: RunView,
  number: number,
  changes: ChangesNow,
  begun: Partial<RunInList> = {},
): RunInList => {
  const { paths } = inList([run], number);
  return { number, ...begun, paths: paths.map((path) => ({ ...path, changes })) };
};

/** All five runs of the example, the newest first. */
export const fiveRuns: readonly RunInList[] = [
  ...now.runs.map((run) => entry(run, 5, "unknown")),
  entry(finished, 4, "inYourFolder"),
  entry(failed, 3, "notInYourFolder", { dueAt: day(23, "09:00") }),
  entry(stopped, 2, "notInYourFolder", {
    from: { runId: first.runId, number: 1, stepId: "build", stepName: "Build the retry queue" },
  }),
  entry(first, 1, "nothingChanged", { dueAt: day(18, "09:00") }),
];

const showRun: NonNullable<Answers["showRun"]> = ({ runId }) =>
  Promise.resolve({
    runs: [finished, failed, stopped, first].filter((run) => run.runId === runId),
  });

const startPlaces: NonNullable<Answers["startPlaces"]> = async (input) => {
  const { runs } = await showRun(input);
  const [run = finished] = runs;
  return placesIn(now, run, 6);
};

// What came out of each older run is that of another example.
const cameAs: Readonly<Record<string, string>> = {
  [failed.runId]: "result-failed",
  [stopped.runId]: "result-ended",
  [first.runId]: "result-no-files",
};
const answersOf = ({ runId }: { readonly runId: string }): Answers =>
  results.answers[cameAs[runId] ?? "result"] ?? {};

/** The example of the list of all runs, and of an old one that is opened. */
export const olderRuns: Lane = {
  works: [now],
  pages: {},
  answers: {
    runs: {
      ...results.answers["result"],
      listRuns: () => Promise.resolve({ runs: fiveRuns }),
      showRun,
      startPlaces,
      runResult: (input) => answersOf(input).runResult!(input),
      receipt: (input) => answersOf(input).receipt!(input),
      runFiles: (input) => answersOf(input).runFiles!(input),
    },
  },
};
