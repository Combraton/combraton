// What the fake server answers when a screen asks for more than the work itself.
import { checkWorkflow, type Template } from "@combraton/drawing";
import type {
  Comparison,
  MemoryRow,
  ProjectView,
  Receipt,
  StepDetails,
} from "@combraton/drawing/views";

import healthEndpoint from "./drawings/add-health-endpoint.json" with { type: "json" };
import searchMigration from "./drawings/assess-search-migration.json" with { type: "json" };
import doubleMessages from "./drawings/fix-double-messages.json" with { type: "json" };
import releaseVersion from "./drawings/release-a-version.json" with { type: "json" };
import failedMessages from "./drawings/retry-failed-messages.json" with { type: "json" };
import dependency from "./drawings/upgrade-a-dependency.json" with { type: "json" };
import { pickupGoal } from "./pickup.ts";
import { projectId } from "./runs.ts";

/** Drawings that real agents made, as they wrote them. */
export const agentDrawings: Readonly<Record<string, unknown>> = {
  "add-health-endpoint": healthEndpoint,
  "assess-search-migration": searchMigration,
  "fix-double-messages": doubleMessages,
  "release-a-version": releaseVersion,
  "retry-failed-messages": failedMessages,
  "upgrade-a-dependency": dependency,
};

const from = { workId: "done", runId: "done-run-1", stepId: "read", chatId: "chat-read" };

/** The memory of the example project: confirmed, not confirmed, and one that may be outdated. */
export const memories: readonly MemoryRow[] = [
  {
    memoryId: "memory-1",
    kind: "finding",
    text: "All pickup messages go through src/notify/send.ts.",
    by: "claude",
    confirmed: true,
    maybeOutdated: true,
    changedFiles: ["src/notify/send.ts"],
    files: ["src/notify/send.ts"],
    savedAt: "2026-12-10T09:00:00.000Z",
    source: from,
    uses: [
      {
        how: "given",
        by: "codex",
        workId: "done",
        stepId: "build",
        chatId: "chat-build",
        at: "2026-12-24T10:16:00.000Z",
      },
      {
        how: "actedOn",
        by: "codex",
        workId: "done",
        stepId: "build",
        chatId: "chat-build",
        at: "2026-12-24T10:18:00.000Z",
      },
    ],
  },
  {
    memoryId: "memory-2",
    kind: "decision",
    text: "Use Postgres only. No second datastore.",
    by: "person",
    confirmed: true,
    maybeOutdated: false,
    changedFiles: [],
    files: [],
    savedAt: "2026-12-11T09:00:00.000Z",
    source: { workId: null, runId: null, stepId: null, chatId: null },
    uses: [],
  },
  {
    memoryId: "memory-3",
    kind: "rejected",
    text: "Trying again inside the web request was tried and rejected. It blocked the page.",
    by: "codex",
    confirmed: false,
    maybeOutdated: false,
    changedFiles: [],
    files: ["src/notify/send.ts"],
    savedAt: "2026-12-12T09:00:00.000Z",
    source: from,
    uses: [],
  },
];

const patch = `diff --git a/src/notify/send.ts b/src/notify/send.ts
--- a/src/notify/send.ts
+++ b/src/notify/send.ts
@@ -31,3 +31,3 @@
 const body = arrivalText(parcel);
-await provider.sendText(owner.phone, body);
+await enqueue({ parcelId: parcel.id, event: "arrived", to: owner.phone, body });
 log.info("message sent");
`;

const notes: Receipt["decisions"] = [
  {
    memoryId: "memory-4",
    kind: "decision",
    text: "Mark a message as sending before the send.",
    by: "codex",
    confirmed: false,
    files: ["src/notify/worker.ts"],
  },
];

/** What one step was given in one of its rounds, and what came out of it. */
export const stepDetails = (runId: string, stepId: string, round: number): StepDetails => ({
  runId,
  stepId,
  round,
  brief: "Build the retry queue to the approved plan. Write tests. Use Postgres only.",
  memoryGiven: [
    {
      memoryId: "memory-1",
      text: "All pickup messages go through src/notify/send.ts.",
      confirmed: true,
      maybeOutdated: true,
    },
    {
      memoryId: "memory-2",
      text: "Use Postgres only. No second datastore.",
      confirmed: true,
      maybeOutdated: false,
    },
  ],
  memoryText:
    "What this project already knows:\n1. All pickup messages go through src/notify/send.ts.\n2. Use Postgres only.",
  notSearched: ["Chats that were deleted"],
  command:
    stepId === "tests"
      ? { command: "npm test -- notify", exitCode: 0, output: "Tests  38 passed (38)\n" }
      : null,
  changedFiles: [{ path: "src/notify/send.ts", how: "changed", patch }],
  notes,
  attempts: 1,
});

/** The receipt of the finished example. One agent does not report its cost. */
export const receipt = (runId: string): Receipt => ({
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

/** Both paths of the example with two paths. */
export const comparison: Comparison = {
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
    { path: "src/notify/send.ts", first: patch, second: patch },
    { path: "src/notify/queue.ts", first: patch, second: null },
  ],
};

/** A project that was never asked how to prepare a new folder. */
export const project: ProjectView = {
  projectId,
  problem: null,
  setup: null,
  suggestion: { prepareCommand: "npm install", ignoredFiles: [".env"] },
  drawingRules: "Always run npm test before asking me.",
};

/** The templates of the example project, made from the real drawings. */
export const templates: readonly Template[] = Object.entries(agentDrawings).flatMap(
  ([templateId, drawing], index) => {
    const { workflow } = checkWorkflow(drawing, "agent");
    const place = index < 3 ? "builtIn" : index < 5 ? "project" : "yours";
    return workflow === null ? [] : [{ templateId, from: place, workflow }];
  },
);
