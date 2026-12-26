// What the screen says before "Redo" must be what the runner then does.
import type { Loop, Step } from "@combraton/drawing";
import { redoSentence } from "@combraton/drawing";
import type { Trouble } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { readHistory } from "../src/history.ts";
import type { RunEvent } from "../src/index.ts";
import { nextMove } from "../src/next-move.ts";
import { agent, check, checked, did, numbered, review, runOf, unhappy } from "./drawings.ts";

const steps: readonly Step[] = [
  agent("build"),
  review("look", ["build"]),
  check("tests", ["look"], "npm test"),
];
const once: readonly Loop[] = [{ from: "look", backTo: "build", max: 1 }];

const paused = (stepId: string, why: Trouble): RunEvent => ({
  type: "paused",
  stepId,
  why,
  text: "",
});
const ended = (stepId: string, why: Trouble) => did(stepId, 1, { outcome: "failed", why });
const stopped: readonly RunEvent[] = [
  ...did("build"),
  ...did("look"),
  ...checked("tests", 1).slice(0, 1),
  {
    type: "checkEnded",
    stepId: "tests",
    round: 1,
    command: "npm test",
    exitCode: null,
    output: "",
  },
];

// Each reason a review or a check can stand at, with what happened until then.
const cases: ReadonlyArray<
  readonly [string, string, Trouble, readonly RunEvent[], readonly Loop[]]
> = [
  [
    "a check that failed",
    "tests",
    "checkFailed",
    [...did("build"), ...did("look"), ...checked("tests", 1)],
    [],
  ],
  ["a check that the person stopped", "tests", "youStopped", stopped, []],
  [
    "a review that is still not content",
    "look",
    "loopLimit",
    [
      ...did("build"),
      ...did("look", 1, unhappy),
      { type: "sentBack", from: "look", to: "build", round: 2, note: "Again" },
      ...did("build", 2),
      ...did("look", 2, unhappy),
    ],
    once,
  ],
  ...(
    ["noResult", "crashed", "limitReached", "signedOut", "youStopped", "agentFailed"] as const
  ).map(
    (why) =>
      [
        `a review that ended: ${why}`,
        "look",
        why,
        [...did("build"), ...ended("look", why)],
        [],
      ] as const,
  ),
];

describe("the sentence before another try", () => {
  it.each(cases)("is true for %s", (_what, stepId, why, events, loops) => {
    const input = runOf(steps, loops);
    const move = nextMove(
      input,
      readHistory(
        input,
        numbered([
          ...events,
          paused(stepId, why),
          { type: "continued", stepId, redo: true, note: "Look at the names" },
        ]),
      ),
    );
    const sentence = redoSentence(steps, { stepId, why }) ?? "";
    expect(sentence.includes("the agent before this")).toBe(move.type === "sendBack");
    if (move.type !== "sendBack") expect(sentence).toMatch(/runs again/);
  });
});
