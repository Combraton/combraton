// What the examples of finished runs are made of: two paths, their files and their receipts.
import type { Comparison, Receipt, RunView, StepState, StepView } from "@combraton/drawing/views";

import { pickupGoal, pickupWorkflow } from "./pickup.ts";
import { done, minute, runAt, step } from "./story.ts";

/** A difference of one file, as git writes it. */
export const patchOf = (path: string, was: string, now: string): string =>
  `diff --git a/${path} b/${path}
--- a/${path}
+++ b/${path}
@@ -1,2 +1,2 @@
 import { provider } from "./provider";
-${was}
+${now}
`;

const sent = "await provider.sendText(owner.phone, body);";

type InOnePath = NonNullable<Comparison["files"][number]["first"]>;

/** What one path did to a file of an example: new text in an existing file, unless `how` says more. */
export const inPath = (
  path: string,
  now: string,
  how: InOnePath["how"] = "changed",
): InOnePath => ({
  how,
  patch: patchOf(path, sent, now),
});

const file = (
  path: string,
  first: string | null,
  second: string | null,
  how: InOnePath["how"] = "changed",
) => ({
  path,
  first: first === null ? null : inPath(path, first, how),
  second: second === null ? null : inPath(path, second, how),
});

/** The files of the story: the two paths keep the message that waits in different places. */
export const storyFiles: Comparison["files"] = [
  file("src/notify/send.ts", "await enqueue(message);", "await outbox.add(parcel, body);"),
  file("src/notify/queue.ts", "export async function enqueue(message) {}", null, "added"),
  file("db/0012_outgoing.sql", "create table outgoing (key text primary key);", null, "added"),
  file("src/parcels/update.ts", null, "await tx.insert(outbox).values(message);"),
  file(
    "test/notify/send.test.ts",
    "it('does not send twice from the queue')",
    "it('does not send twice')",
  ),
  file("docs/retries.md", "Give up after 6 hours.", "Give up after 6 hours."),
];

const steps = (special: Readonly<Record<string, readonly [StepState, Partial<StepView>?]>>) =>
  pickupWorkflow.steps.map(({ id }, index) => {
    const [state, change] = special[id] ?? ["done"];
    return step(id, state, { reused: index < 4, ...(index < 4 ? { cost: null } : {}), ...change });
  });

/** A second path that builds the retries again in another way, from the same plan and answer. */
export function secondRun(
  special: Readonly<Record<string, readonly [StepState, Partial<StepView>?]>> = {},
  change: Partial<RunView> = {},
): RunView {
  return runAt('Finished. "Notification tests" passed.', [], {
    runId: "run-2",
    path: "second",
    state: "done",
    branchedFrom: {
      runId: "run-1",
      stepId: "build",
      kind: "redo",
      note: "No new table. Keep it on the parcel.",
    },
    steps: steps({
      build: ["done", { line: "Added two columns to parcels and 4 tests.", cost: 0.3 }],
      review: ["done", { line: "Approved. Sending happens in one place." }],
      tests: ["done", { line: "36 tests passed." }],
      ...special,
    }),
    startedAt: minute(35),
    endedAt: minute(47),
    ...change,
  });
}

/** The first path of the examples: finished, and proved by its tests. */
export const firstRun: RunView = { ...done, now: 'Finished. "Notification tests" passed.' };

const note = (id: number, text: string, more: Partial<Receipt["decisions"][number]> = {}) => ({
  memoryId: `memory-${id}`,
  kind: "decision" as const,
  text,
  by: "codex" as const,
  confirmed: false,
  files: [],
  ...more,
});

const kinds = ["decision", "finding", "rejected"] as const;

/** Fifteen notes of all kinds, for a receipt that has much to decide. */
export const manyNotes: Receipt["decisions"] = Array.from({ length: 15 }, (_, index) => ({
  ...note(
    index + 1,
    `Note ${index + 1}: the provider may report "failed" for a message that it did deliver.`,
    { by: index % 2 === 0 ? "codex" : "claude" },
  ),
  kind: kinds[index % 3] ?? "finding",
}));

/** The receipt of the first path. Codex does not report what it costs. */
export const firstReceipt: Receipt = {
  runId: "run-1",
  asked: pickupGoal,
  done: [
    { name: "Read how sending works", line: "Found three places that send messages." },
    { name: "Plan the retry rules", line: "One key per parcel and event stops a second send." },
    { name: "How long to try", line: 'You chose "6 hours".' },
    { name: "Build the retry queue", line: "Added a retry queue, a table and 6 tests." },
    { name: "Review the change", line: "Approved. All three messages go through the queue." },
  ],
  proved: [{ name: "Notification tests", command: "npm test -- notify", line: "38 tests passed." }],
  notProved: ["Nothing checked the admin page."],
  decisions: [
    note(1, "Mark a message as sending before the send."),
    note(2, "Keeping sent keys in memory is lost on a restart.", {
      kind: "rejected",
      by: "claude",
    }),
  ],
  files: storyFiles.filter(({ first }) => first !== null).map(({ path }) => path),
  cost: 1.24,
  costMissingFor: ["codex"],
  milliseconds: 1_860_000,
  mergedAt: null,
};

/** The receipt of the second path. */
export const secondReceipt: Receipt = {
  ...firstReceipt,
  runId: "run-2",
  done: [
    ...firstReceipt.done.slice(0, 3),
    { name: "Build the retry queue", line: "Added two columns to parcels and 4 tests." },
    { name: "Review the change", line: "Approved. Sending happens in one place." },
  ],
  proved: [{ name: "Notification tests", command: "npm test -- notify", line: "36 tests passed." }],
  notProved: ["Nothing checked the admin page.", "No test starts two workers at the same time."],
  decisions: [note(3, "The parcel row and the message are written in one transaction.")],
  files: storyFiles.filter(({ second }) => second !== null).map(({ path }) => path),
  cost: 0.3,
  costMissingFor: ["codex"],
  milliseconds: 720_000,
};

/** The two summaries, as the server makes them from the same runs as the receipts. */
export const storyPaths: Comparison["paths"] = [
  {
    runId: "run-1",
    path: "first",
    approach: "A new table holds the messages that wait. A worker sends them.",
    checksPassed: 1,
    checksFailed: 0,
    reviewRounds: 2,
    wentWrong: ["One test failed once: a restart sent a message twice."],
    filesChanged: 5,
    milliseconds: 1_860_000,
    cost: 1.24,
    notProved: firstReceipt.notProved,
  },
  {
    runId: "run-2",
    path: "second",
    approach: "The parcels table gets two more columns. No new table.",
    checksPassed: 1,
    checksFailed: 0,
    reviewRounds: 1,
    wentWrong: [],
    filesChanged: 4,
    milliseconds: 720_000,
    cost: 0.3,
    notProved: secondReceipt.notProved,
  },
];
