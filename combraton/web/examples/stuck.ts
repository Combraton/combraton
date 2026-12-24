// Runs that stand still: stopped by the person, not prepared, and tests that fail too often.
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
        "npm error code ERESOLVE",
        "npm error ERESOLVE could not resolve",
        "npm error While resolving: fernpost@2.4.0",
        "npm error Found: react@19.2.0",
      ].join("\n"),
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
      output: [
        "x does not send twice when the worker restarts mid send",
        "  expected 1 text message, got 2",
        "  at test/notify/queue.test.ts:88",
      ].join("\n"),
      actions: ["continue", "redo", "end"],
    },
  },
);
