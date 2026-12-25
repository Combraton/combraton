// Runs in which an agent wants to run a command.
import type { Receipt } from "@combraton/drawing/views";

import { runAt, step } from "./story.ts";

/** An agent wants to run a command and waits for a yes or no in its chat. */
export const asksPermission = runAt(
  "Codex asks to run a command.",
  [step("build", "needsYou", { line: "Wants to change the database" })],
  {
    state: "needsYou",
    requests: [
      {
        kind: "permission",
        requestId: "request-2",
        stepId: "build",
        chatId: "chat-build",
        title: "Codex wants to run a command.",
        detail: "npm run db:migrate",
        canAllowForRun: true,
      },
    ],
  },
);

/** It was allowed for the run, and the agent ran it twice more since. */
export const allowedForRun = runAt(
  "Codex builds the retry queue.",
  [step("build", "working", { line: "Saving the key before the send" })],
  {
    allowedForRun: [
      {
        requestId: "request-2",
        stepId: "build",
        command: "npm run db:migrate",
        folder: "/Users/you/.combraton/runs/pickup",
      },
    ],
    allowedByItself: [
      {
        stepId: "build",
        command: "npm run db:migrate",
        at: ["2026-12-24T10:41:00.000Z", "2026-12-24T10:52:00.000Z"],
      },
    ],
  },
);

/** The receipt of that run in the middle of its work. */
export const receiptOfAllowed: Receipt = {
  runId: allowedForRun.runId,
  asked: "Send the pickup messages again that failed.",
  done: [{ name: "Agree on a plan", line: "One queue in Postgres" }],
  proved: [],
  notProved: ["No command checked this work."],
  allowedByItself: [{ name: "Build the retry queue", command: "npm run db:migrate", times: 2 }],
  decisions: [],
  files: ["src/notify/send.ts"],
  cost: null,
  costMissingFor: ["codex"],
  milliseconds: 1_260_000,
  mergedAt: null,
};
