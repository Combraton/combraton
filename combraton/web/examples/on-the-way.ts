// A finished run in which work went back twice: first by the review, then by the tests.
import type { RunLog } from "@combraton/drawing/views";

import { loops, minute, runAt, step } from "./story.ts";

const again = (endedAt: number, round: number) => ({
  round,
  startedAt: minute(endedAt - 3),
  endedAt: minute(endedAt),
});

/** The build in its third round, and what it brought. */
export const sentBack = runAt(
  "Finished. The notification tests passed.",
  [
    step("build", "done", again(44, 3)),
    step("review", "done", again(48, 3)),
    step("tests", "done", { ...again(52, 2), proved: true }),
  ],
  { state: "done", endedAt: minute(52), loops: loops(2) },
);

const check = { type: "check", stepId: "tests", command: "npm test -- notify" } as const;
const took = { milliseconds: 41_000, missing: 0, cutOff: false } as const;

/** What its log has besides the chats. */
export const sentBackLog: RunLog = {
  chats: [],
  lines: [
    {
      number: 1,
      at: minute(28),
      event: {
        type: "round",
        stepId: "build",
        round: 2,
        reasons: [
          {
            by: "review",
            name: "Review the change",
            why: "Save the key before the send, not after it. A stop between the two sends it twice.",
          },
        ],
      },
    },
    {
      number: 2,
      at: minute(40),
      event: {
        ...check,
        ...took,
        round: 1,
        exitCode: 1,
        line: "1 of 38 tests failed.",
        output: "Tests  1 failed, 37 passed (38)",
      },
    },
    {
      number: 3,
      at: minute(41),
      event: {
        type: "round",
        stepId: "build",
        round: 3,
        reasons: [{ by: "check", name: "Notification tests", why: "npm test -- notify" }],
      },
    },
    {
      number: 4,
      at: minute(52),
      event: {
        ...check,
        ...took,
        round: 2,
        exitCode: 0,
        line: "38 tests passed.",
        output: "Tests  38 passed (38)",
      },
    },
  ],
};
