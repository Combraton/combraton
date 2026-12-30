// Runs that stand still: stopped by the person, not prepared, and tests that fail too often.
import { tooLongLine } from "@combraton/drawing";
import type { Pause, Trouble } from "@combraton/drawing/views";

import { loops, runAt, step } from "./story.ts";

/** The person pressed Stop on the build. */
export const stopped = runAt(
  "You stopped Build the retry queue.",
  [step("build", "stopped", { line: "Stopped after 4 minutes." })],
  {
    state: "paused",
    pause: {
      stepId: "build",
      why: "youStopped",
      text: "You stopped this step. Its files are kept.",
      output: null,
      exitCode: null,
      actions: ["continue", "redo", "end"],
    },
  },
);

/** The command that prepares the folder failed, so no step has started. */
export const couldNotPrepare = runAt(
  "The folder could not be prepared.",
  [step("read", "waiting"), step("errors", "waiting")],
  {
    state: "paused",
    pause: {
      stepId: null,
      why: "prepareFailed",
      text: "npm install failed, so no step has started.",
      output: [
        ...Array.from({ length: 40 }, (_, at) => `npm warn deprecated old-package-${at + 1}@1.0.0`),
        "npm error code ERESOLVE",
        "npm error ERESOLVE could not resolve",
        "npm error While resolving: fernpost@2.4.0",
        "npm error Found: react@19.2.0",
      ].join("\n"),
      exitCode: null,
      actions: ["continue", "end"],
    },
  },
);

/** The build could not make the tests pass in three rounds, so the run waits for the person. */
export const failed = runAt(
  "Paused. The tests still fail after 3 rounds.",
  [
    step("build", "done", {
      round: 3,
      line: "Saved the key after the send, so a restart misses it.",
    }),
    step("review", "done", { line: "Approved. All three messages go through the queue." }),
    step("tests", "failed", {
      round: 3,
      line: "1 of 38 tests failed: a restart sends the same message twice.",
    }),
  ],
  {
    state: "paused",
    loops: loops(3),
    pause: {
      stepId: "tests",
      why: "loopLimit",
      text: "The tests still fail after 3 rounds, so nothing more runs by itself.",
      exitCode: 1,
      output: [
        "× does not send twice when the worker restarts mid send",
        "  expected 1 text message, got 2",
        "  at test/notify/queue.test.ts:88",
      ].join("\n"),
      actions: ["continue", "redo", "end"],
    },
  },
);

/** The person stopped the tests, which hung. */
const stoppedCheck = runAt(
  "You stopped Notification tests.",
  [
    step("build", "done", { line: "All three messages go through the queue." }),
    step("review", "done", { line: "Approved." }),
    step("tests", "stopped", { line: "Stopped after 4 minutes." }),
  ],
  {
    state: "paused",
    pause: {
      stepId: "tests",
      why: "youStopped",
      text: "You stopped this step. Its files are kept.",
      output: null,
      exitCode: null,
      actions: ["continue", "redo", "end"],
    },
  },
);

/** The review and the agent disagree, and neither gives in. */
const disagree = runAt(
  "“Review the change” still wants changes after going back 2 times.",
  [
    step("build", "done", { round: 3, line: "Failed messages are kept for 6 hours." }),
    step("review", "failed", { round: 3, line: "Not approved: 6 hours are too short." }),
  ],
  {
    state: "paused",
    loops: loops(1, 3),
    pause: {
      stepId: "review",
      why: "loopLimit",
      text: "“Review the change” still wants changes after going back 2 times.",
      output: null,
      exitCode: null,
      sides: [
        { title: "“Review the change” asks for this", text: "Keep failed messages for 30 days." },
        {
          title: "“Build the retry queue” said last",
          text: "I did not change it. You chose 6 hours.",
        },
      ],
      actions: ["continue", "redo", "end"],
    },
  },
);

const cutOff = "The app was stopped while this command ran. It may have done its work.";
/** The app was stopped during a command that cannot be taken back. */
const cutOffCheck = runAt(
  cutOff,
  [
    step("build", "done", { line: "All three messages go through the queue." }),
    step("review", "done", { line: "Approved." }),
    step("tests", "stopped", { line: "Stopped.", warning: cutOff }),
  ],
  {
    state: "paused",
    pause: {
      stepId: "tests",
      why: "restarted",
      text: cutOff,
      output: null,
      exitCode: null,
      actions: ["continue", "redo", "end"],
    },
  },
);

// A run that stands at the build, for one of the reasons the build itself can give.
function atBuild(
  why: Trouble,
  text: string,
  state: "failed" | "stopped" = "failed",
  actions: Pause["actions"] = ["continue", "redo", "end"],
) {
  return runAt(text, [step("build", state, { line: text, chatId: "chat-build" })], {
    state: "paused",
    pause: { stepId: "build", why, text, output: null, exitCode: null, actions },
  });
}

const tooLong =
  "“Build the retry queue” did not start. What it would be told has 137,412 letters, and at most 120,000 fit. The longest part that you can shorten is its own text, with 64,208 letters. Ask for a shorter one in the chat of this workflow, press Apply, and then Continue.";

const notBegun = { line: tooLongLine, round: 0, chatId: null, startedAt: null };

/** One run for each other reason a run can stand still, by the name of its example. */
export const otherTroubles = {
  "loop-disagrees": disagree,
  "stopped-check": stoppedCheck,
  "cut-off-check": cutOffCheck,
  "signed-out": atBuild("signedOut", "Codex is signed out. Sign in, then continue."),
  "limit-reached": atBuild(
    "limitReached",
    "Codex has reached its limit. Continue when it is reset.",
  ),
  crashed: atBuild("crashed", "Codex broke off in the middle of the work."),
  restarted: atBuild(
    "restarted",
    "The app was restarted while the agent worked on this step.",
    "stopped",
  ),
  "agent-failed": atBuild("agentFailed", "Codex ended with an error."),
  "too-long": runAt(tooLong, [step("build", "failed", notBegun)], {
    state: "paused",
    pause: {
      stepId: "build",
      why: "agentFailed",
      text: tooLong,
      isTooLong: true,
      output: null,
      exitCode: null,
      actions: ["continue", "end"],
    },
  }),
  "no-result": atBuild("noResult", "The agent ended without a result."),
  "folder-gone": atBuild("folderMissing", "The folder of this run is gone.", "failed", ["end"]),
  "check-not-run": runAt(
    "Notification tests did not pass.",
    [step("tests", "failed", { line: "Failed with exit code 127." })],
    {
      state: "paused",
      pause: {
        stepId: "tests",
        why: "checkFailed",
        text: "The check “Notification tests” failed.",
        output: "sh: npm: command not found",
        exitCode: 127,
        actions: ["continue", "redo", "end"],
      },
    },
  ),
};
