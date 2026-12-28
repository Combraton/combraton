// After the run: its receipt, two paths beside each other, and the merge of one.
import type {
  Comparison,
  MergeResult,
  Receipt,
  RunView,
  ToMerge,
  WorkView,
} from "@combraton/drawing/views";

import {
  firstReceipt,
  firstRun,
  inPath,
  manyNotes,
  patchOf,
  secondReceipt,
  secondRun,
  storyFiles,
  storyPaths,
} from "./compare-data.ts";
import { outcomeUnknown } from "../src/problems.ts";
import { type Answers, fails, type Lane, nothing, slowly } from "./lane.ts";
import { resultFrom } from "./run-result.ts";
import { done, minute, runAt, step, work } from "./story.ts";

/** What one example of two paths is made of. Run ids are "run-1" and "run-2" in all of them. */
interface Two {
  readonly name: string;
  readonly runs?: readonly [RunView, RunView];
  readonly receipts?: readonly [Receipt, Receipt];
  readonly paths?: Comparison["paths"];
  readonly files?: Comparison["files"];
  /** How a merge goes. Without it, what the receipt lists is merged. */
  readonly merge?: () => Promise<MergeResult>;
}

const merged = (files: readonly string[], kept: string | null = null): MergeResult => ({
  result: "merged",
  files,
  kept,
});

/** What a merge of one path would do now, when nothing has happened since its receipt. */
function toMergeOf(runId: string, receipt: Receipt, files: Comparison["files"]): ToMerge {
  const side = runId.endsWith("run-2") ? "second" : "first";
  const changes = files.flatMap((file) => {
    const one = file[side];
    return one ? [{ path: file.path, ...one }] : [];
  });
  return { state: `seen ${runId}`, files: changes, notProved: receipt.notProved };
}

function answersOf({
  name,
  receipts = [firstReceipt, secondReceipt],
  paths = storyPaths,
  files = storyFiles,
  merge,
}: Two) {
  const id = (runId: string) => `${name}-${runId}`;
  const receiptFor = (runId: string) => (runId.endsWith("run-2") ? receipts[1] : receipts[0]);
  const comparison: Comparison = {
    sameUntil: "window",
    paths: [
      { ...paths[0], runId: id("run-1") },
      { ...paths[1], runId: id("run-2") },
    ],
    files,
  };
  return {
    compare: () => Promise.resolve(comparison),
    receipt: ({ runId }) => Promise.resolve({ ...receiptFor(runId), runId }),
    runResult: ({ runId }) => Promise.resolve(resultFrom(receiptFor(runId), runId)),
    toMerge: ({ runId }) => Promise.resolve(toMergeOf(runId, receiptFor(runId), files)),
    merge: merge ?? (({ runId }) => Promise.resolve(merged(receiptFor(runId).files))),
    decideMemory: nothing,
  } satisfies Answers;
}

const two = ({ name, runs = [firstRun, secondRun()] }: Two): WorkView =>
  work(name, { runs: [...runs] });

const running = secondRun(
  {
    build: ["working", { line: "Writing the two columns" }],
    review: ["waiting"],
    tests: ["waiting"],
  },
  { state: "running", now: "Codex works on the new path.", endedAt: null },
);

const failedSecond = secondRun(
  {
    build: ["done", { line: "Added two columns to parcels and 4 tests.", round: 3 }],
    tests: ["failed", { line: "2 of 36 tests failed: a message was sent twice.", proved: false }],
  },
  { state: "ended", now: "You ended this run." },
);

const failedReceipt: Receipt = {
  ...secondReceipt,
  proved: [],
  notProved: ["“Notification tests” did not pass."],
};

const unprovedRuns: readonly [RunView, RunView] = [
  {
    ...firstRun,
    now: "Finished. No command proved it.",
    steps: firstRun.steps.map((one) =>
      one.stepId === "tests"
        ? { ...one, state: "stopped", proved: false, line: "Stopped, and you went on without it." }
        : one,
    ),
  },
  secondRun({ tests: ["waiting"] }, { state: "ended", now: "You ended this run." }),
];

const unproved = (receipt: Receipt, why: string): Receipt => ({
  ...receipt,
  proved: [],
  notProved: [
    why,
    "An agent approved what “Build the retry queue” changed, but no command checked it.",
  ],
});

const noCost = (receipt: Receipt): Receipt => ({
  ...receipt,
  cost: null,
  costMissingFor: ["claude", "codex"],
});

const changedTo = (path: string, now: string) =>
  ({ how: "changed", patch: patchOf(path, "return text;", now) }) as const;

const sameFiles: Comparison["files"] = storyFiles.slice(0, 2).map(({ path }) => {
  const same = changedTo(path, "return queued(text);");
  return { path, first: same, second: same };
});

const sixtyFiles: Comparison["files"] = Array.from({ length: 60 }, (_, index) => {
  const path = `src/notify/messages/kind-${String(index + 1).padStart(2, "0")}.ts`;
  const one = changedTo(path, "return queued(text);");
  const other = changedTo(path, "return stored(text);");
  if (index < 20) return { path, first: one, second: other };
  if (index < 35) return { path, first: one, second: null };
  if (index < 50) return { path, first: null, second: other };
  return { path, first: one, second: one };
});

// A file that is not text, one that a path removes, and a name that reads other than it is.
const oddFiles: Comparison["files"] = [
  ...storyFiles.slice(0, 1),
  {
    path: "public/logo.png",
    first: { how: "changed", patch: null },
    second: { how: "changed", patch: null },
  },
  {
    path: "src/notify/old-send.ts",
    first: inPath("src/notify/old-send.ts", "", "removed"),
    second: null,
  },
  { path: "src/\u202Est.exe", first: null, second: { how: "added", patch: null } },
];

const changed = (receipt: Receipt, side: "first" | "second"): Receipt => ({
  ...receipt,
  files: sixtyFiles.filter((file) => file[side] !== null).map(({ path }) => path),
});

// A summary of the story whose count of files fits the files of the example.
const pathWith = (side: 0 | 1, filesChanged: number, approach = storyPaths[side].approach) => ({
  ...storyPaths[side],
  filesChanged,
  approach,
});

const pairs: readonly Two[] = [
  { name: "two-paths" },
  { name: "second-taken", runs: [firstRun, secondRun({}, { mergedAt: minute(50) })] },
  {
    name: "folders-removed",
    runs: [{ ...firstRun, folderRemoved: true }, secondRun({}, { folderRemoved: true })],
  },
  {
    name: "one-failed",
    runs: [firstRun, failedSecond],
    receipts: [firstReceipt, failedReceipt],
  },
  { name: "still-running", runs: [firstRun, running] },
  {
    name: "no-difference",
    files: sameFiles,
    paths: [pathWith(0, sameFiles.length), pathWith(1, sameFiles.length, storyPaths[0].approach)],
    receipts: [
      { ...firstReceipt, files: sameFiles.map(({ path }) => path) },
      { ...firstReceipt, files: sameFiles.map(({ path }) => path) },
    ],
  },
  {
    name: "sixty-files",
    files: sixtyFiles,
    paths: [pathWith(0, 45), pathWith(1, 45)],
    receipts: [changed(firstReceipt, "first"), changed(secondReceipt, "second")],
  },
  {
    name: "clash",
    merge: () =>
      Promise.resolve({ result: "clash", files: ["src/notify/send.ts", "src/parcels/update.ts"] }),
  },
  {
    name: "saved-while-merging",
    merge: () => Promise.resolve(merged(["src/notify/send.ts"], "~/.combraton/kept/run-2")),
  },
  { name: "changed-since", merge: () => Promise.resolve({ result: "notSeen" }) },
  { name: "no-answer", merge: () => Promise.reject(outcomeUnknown()) },
  { name: "slow-merge", merge: slowly(merged(["src/notify/send.ts"]), 60_000) },
  { name: "cannot-compare", files: oddFiles, paths: [pathWith(0, 3), pathWith(1, 3)] },
  {
    name: "nothing-proved",
    runs: unprovedRuns,
    receipts: [
      unproved(firstReceipt, "“Notification tests” was stopped before its end."),
      unproved(secondReceipt, "“Notification tests” did not run."),
    ],
  },
  { name: "no-cost", receipts: [noCost(firstReceipt), noCost(secondReceipt)] },
  { name: "compare-error" },
];

/** A run that was given up while the build was at work. */
const endedEarly = runAt("You ended this run.", [step("build", "stopped", { line: "Stopped." })], {
  state: "ended",
  endedAt: minute(19),
});

const single = (name: string, receipt: Partial<Receipt>, run: RunView = firstRun) => ({
  work: work(name, { runs: [run] }),
  answers: {
    receipt: ({ runId }: { readonly runId: string }) =>
      Promise.resolve({ ...firstReceipt, ...receipt, runId }),
    toMerge: ({ runId }: { readonly runId: string }) =>
      Promise.resolve(toMergeOf(runId, { ...firstReceipt, ...receipt }, storyFiles)),
    merge: () => Promise.resolve(merged(receipt.files ?? firstReceipt.files)),
    decideMemory: nothing,
  } satisfies Answers,
});

const singles = [
  single("receipt-no-notes", { decisions: [] }),
  single("receipt-15-notes", { decisions: manyNotes }),
  single(
    "receipt-ended-early",
    {
      done: firstReceipt.done.slice(0, 3),
      proved: [],
      notProved: [
        "“Build the retry queue” was stopped before its end.",
        "“Review the change” did not run.",
        "“Notification tests” did not run.",
      ],
      decisions: [],
      files: [],
      cost: null,
      milliseconds: 1_140_000,
    },
    endedEarly,
  ),
  single("folder-removed", {}, { ...done, folderRemoved: true }),
  single("receipt-merged", { mergedAt: minute(40) }, { ...done, mergedAt: minute(40) }),
];

/** How the server answers after the run, for every example that says nothing of its own. */
export const compareAnswers = {
  ...answersOf({ name: "two-paths" }),
  branchFrom: () => Promise.resolve({ runId: "two-paths-run-2" }),
  receipt: ({ runId }) =>
    Promise.resolve({ ...(runId.endsWith("run-2") ? secondReceipt : firstReceipt), runId }),
} satisfies Answers;

/** The examples of finished runs. */
export const compare: Lane = {
  works: [work("done", { runs: [done] }), ...pairs.map(two), ...singles.map((one) => one.work)],
  pages: {},
  answers: {
    ...Object.fromEntries(pairs.map((pair) => [pair.name, answersOf(pair)])),
    ...Object.fromEntries(singles.map((one) => [one.work.workId, one.answers])),
    "compare-error": { compare: fails("The two paths could not be compared.", "Try again.") },
  },
};
