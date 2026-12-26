// A finished run for the tests of the log: its check failed once, and the agent mended it.
import type { RunLog, RunLogEvent } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";

import { runs, says, searches, second, told, item } from "./logExamples";

type Items = readonly ReturnType<typeof says>[];

const edits = (
  chatId: string,
  at: number,
  fileName: string,
  additions: number,
  deletions: number,
) =>
  item(chatId, at, {
    type: "file_change",
    fileName,
    additions,
    deletions,
    operation: deletions === 0 ? "create" : "edit",
  });

const reads = (chatId: string, at: number, path: string) =>
  item(chatId, at, {
    type: "dynamic_tool",
    toolName: "Read",
    title: `Read ${path}`,
    input: { file_path: path },
  });

/** What the agent of each step did, by the step. */
export function chatsOfStory(chatId: (stepId: string) => string): Readonly<Record<string, Items>> {
  const read = chatId("read");
  const plan = chatId("plan");
  const build = chatId("build");
  const review = chatId("review");
  const files = ["send.ts", "arrived.ts", "nightly.ts", "worker.ts"];
  return {
    [read]: [
      told(read, 0, "Read how messages are sent.", "app"),
      ...files.map((file, index) => reads(read, 5 + index * 4, `src/notify/${file}`)),
      searches(read, 30),
      says(read, 40, "Three places send messages. None of them tries again."),
    ],
    [plan]: [
      says(plan, 80, "One key per parcel and event stops a second send."),
      told(plan, 90, "Keep it in Postgres, please.", "person"),
      says(plan, 95, "Yes. One table, no second datastore."),
    ],
    [build]: [
      told(build, 120, "Build the retry queue.", "app"),
      edits(build, 130, "src/notify/queue.ts", 96, 0),
      runs(build, 150, "npm test -- queue", 1),
      edits(build, 170, "src/notify/worker.ts", 41, 2),
      runs(build, 190, "npm test -- queue"),
      says(build, 200, "The queue sends each message once."),
      told(build, 262, "npm test -- notify failed.", "app"),
      says(build, 270, "The row is marked as sent only after the send returns."),
      edits(build, 280, "src/notify/worker.ts", 14, 3),
    ],
    [review]: [
      runs(review, 215, "git diff HEAD~1"),
      says(review, 225, "Approved. The key is saved before the send."),
    ],
  };
}

const check = (round: number, exitCode: number, output: string): RunLogEvent => ({
  type: "check",
  stepId: "tests",
  round,
  command: "npm test -- notify",
  exitCode,
  milliseconds: 24_000,
  output,
  missing: 0,
  cutOff: false,
});

const sentBack = { by: "check", name: "Notification tests", why: "npm test -- notify" } as const;
const events: readonly (readonly [number, RunLogEvent])[] = [
  [100, { type: "asked", stepId: "window", text: "How long should we keep trying?" }],
  [115, { type: "answered", stepId: "window", text: "6 hours" }],
  [260, check(1, 1, "× does not send twice\nTests  1 failed, 37 passed (38)")],
  [261, { type: "round", stepId: "build", round: 2, reasons: [sentBack] }],
  [290, { type: "note", stepId: "build", text: 'Mark a message as "sending" before the send.' }],
  [300, { type: "round", stepId: "tests", round: 2, reasons: [] }],
  [330, check(2, 0, "Tests  38 passed (38)")],
];

const began = { read: 0, plan: 75, build: 118, review: 210 };

/** What the server tells of this run besides the lines of its chats. */
const logOfStory = (chatId: (stepId: string) => string): RunLog => ({
  chats: Object.entries(began).map(([stepId, from]) => ({
    stepId,
    chatId: chatId(stepId),
    from: second(from),
    to: second(from + 40),
  })),
  lines: events.map(([at, event], index) => ({ number: index + 1, at: second(at), event })),
});

/** Answers `runLog` with this story. The chats have the names that the example `name` gives them. */
export const storyCalls = (name: string): Partial<Calls> => ({
  runLog: async () => logOfStory((stepId) => `${name}-chat-${stepId}`),
});
