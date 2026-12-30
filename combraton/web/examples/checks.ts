// oxlint-disable effecttsgo/global-date -- Plain examples with no Effect runtime.
// A check whose command works: with lines that come, with none yet, and one that failed after many.
import type { CheckNow, StepDetails } from "@combraton/drawing/views";

import { followAnswers } from "./follow.ts";
import { type Lane, oneByOne } from "./lane.ts";
import { loops, runAt, step, work } from "./story.ts";
import { failed } from "./stuck.ts";

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const parts = ["address", "basket", "cancel", "change", "create", "export", "limits", "numbers"];
const passed = (from: number, count: number): readonly string[] =>
  Array.from({ length: count }, (_, at) => {
    const name = `${parts[at % parts.length]}-${from + at}`;
    return `✓ test/notify/${name}.test.ts  ${900 + ((at * 737) % 9000)} ms`;
  });

/** The lines of a command so far, as the server sends them. */
export const checkNow = (lines: readonly string[], isCut = false): CheckNow => ({
  atWork: {
    round: 1,
    startedAt: minutesAgo(2),
    printedAt: lines.length === 0 ? null : minutesAgo(0),
    text: lines.join("\n"),
    isCut,
  },
});

const begins = ["> fernpost@2.4.0 test", "> vitest run notify"];
const testing = runAt("The command is running.", [
  step("build", "done", { line: "All three messages go through the queue." }),
  step("review", "done", { line: "Approved." }),
  step("tests", "working", { line: "Working", startedAt: minutesAgo(2) }),
]);

// The first lines at once, then one more every other second.
const comes = (first: number, more: number) =>
  oneByOne(
    Array.from({ length: more + 1 }, (_, at) => checkNow([...begins, ...passed(1, first + at)])),
  );

const manyLines = [
  ...begins,
  ...passed(1, 49),
  "✗ test/notify/restart.test.ts  4102 ms",
  "  two messages in the same moment make one message",
  "  expected  1 message",
  "  received  2 messages",
  "  at test/notify/restart.test.ts:31",
  "",
  "1 failed, 49 passed",
].join("\n");

const manyDetails = async (
  input: Parameters<typeof followAnswers.stepDetails>[0],
): Promise<StepDetails> => ({
  ...(await followAnswers.stepDetails(input)),
  round: input.round ?? failed.steps.find(({ stepId }) => stepId === input.stepId)?.round ?? 1,
  command: {
    command: "npm test -- notify",
    exitCode: 1,
    output: `${manyLines}\n`,
    lastLines: { text: manyLines, isCut: false },
    startedAt: minutesAgo(5),
    endedAt: minutesAgo(2),
  },
});

/** The examples of a check, by the name of their work. */
export const checks: Lane = {
  works: [
    work("check-working", { runs: [testing] }),
    work("check-many-lines", { runs: [{ ...testing, loops: loops(1) }] }),
    work("check-quiet", { runs: [testing] }),
    work("check-failed", { runs: [failed] }),
  ],
  pages: {},
  answers: {
    "check-working": { watchCheck: comes(12, 20) },
    "check-many-lines": { watchCheck: comes(70, 40) },
    "check-quiet": { watchCheck: oneByOne([checkNow([])]) },
    "check-failed": { stepDetails: manyDetails },
  },
};
