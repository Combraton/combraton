// "What changed" with the log of the run: what happened on the way, and not only the last results.
import type { RunLog, RunLogEvent, RunView, StepView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { changesTold } from "./changes-told.ts";

const at = (minute: number) => `2026-12-24T10:${String(minute).padStart(2, "0")}:00.000Z`;

const done = (() => {
  const run = works.get("done")?.runs[0];
  if (!run) throw new Error("There is no finished run.");
  return run;
})();

/** The finished example with only these steps that have something to tell. */
const runWith = (steps: Readonly<Record<string, Partial<StepView>>>): RunView => ({
  ...done,
  steps: done.steps.map((step) => ({
    ...step,
    ...(steps[step.stepId] ?? { state: "waiting", line: "", endedAt: null }),
  })),
});

const logOf = (...events: readonly (readonly [number, RunLogEvent])[]): RunLog["lines"] =>
  events.map(([minute, event], index) => ({ number: index + 1, at: at(minute), event }));

const check = (exitCode: number, output: string, missing = 0): RunLogEvent => ({
  type: "check",
  stepId: "tests",
  round: 1,
  command: "npm test",
  exitCode,
  milliseconds: 1000,
  output,
  missing,
  cutOff: false,
});

const nameOf = (stepId: string) => done.workflow.steps.find(({ id }) => id === stepId)?.name ?? "";

const round = (by: "review" | "check" | "you", why: string, number = 2): RunLogEvent => ({
  type: "round",
  stepId: "build",
  round: number,
  reasons: [{ by, name: nameOf(by === "check" ? "tests" : "review"), why }],
});

const heads = (run: RunView, lines: RunLog["lines"]) =>
  changesTold(run, {}, lines).map(({ stepId, head }) => `${stepId}: ${head}`);

const built = { state: "done", line: "Built the queue. Ten files.", endedAt: at(20) } as const;
const passed = { state: "done", line: "38 tests passed.", endedAt: at(40) } as const;
const approved = { state: "done", line: "Approved.", endedAt: at(30) } as const;

describe("what changed on the way", () => {
  it("tells the review that sent the work back, the check that failed, and that it passed", () => {
    const run = runWith({ build: built, review: approved, tests: passed });
    const lines = logOf(
      [5, round("review", "Save the key before the send.")],
      [12, check(1, "Tests  1 failed | 37 passed (38)")],
      [13, round("check", "npm test", 3)],
      [40, check(0, "Tests  38 passed (38)")],
    );
    expect(heads(run, lines)).toEqual([
      "tests: 38 tests passed",
      "review: Approved",
      "build: Built the queue",
      "tests: 1 of 38 tests failed",
      "review: Sent the work back",
    ]);
    const last = changesTold(run, {}, lines).at(-1);
    expect(last).toMatchObject({
      rest: "Save the key before the send.",
      name: nameOf("review"),
    });
  });

  it("tells one thing once while the review still shows why it sent the work back", () => {
    const review = { state: "failed", line: "Not approved: one test is missing." } as const;
    const run = runWith({ review: { ...review, endedAt: at(4) } });
    expect(heads(run, [])).toEqual(["review: Not approved: one test is missing"]);
    const again = round("review", "Add the test.");
    // The step that begins the same round a second time, as after a restart, is no more news.
    expect(heads(run, logOf([5, again], [6, again]))).toEqual(["review: Sent the work back"]);
  });

  it("says that the person sent it back, and nothing of pauses, permissions and notes", () => {
    const lines = logOf(
      [1, { type: "note", stepId: "build", text: "A note." }],
      [2, { type: "paused", stepId: "build", text: "You stopped it.", byYou: true }],
      [3, { type: "continued", stepId: "build", redo: false, note: "" }],
      [4, round("you", "")],
    );
    expect(heads(runWith({}), lines)).toEqual(["review: You sent the work back"]);
  });

  it("counts no tests in an output of which it has only the end", () => {
    const lines = logOf([1, check(1, "test result: FAILED. 3 passed; 1 failed", 60)]);
    expect(heads(runWith({}), lines)).toEqual(["tests: Failed with exit code 1"]);
  });

  it("says the sentence of the server, which has the whole output", () => {
    const event = { ...check(1, "the end", 60), line: "2 of 38 tests failed." };
    expect(heads(runWith({}), logOf([1, event]))).toEqual(["tests: 2 of 38 tests failed"]);
  });

  it("gives each line a name of its own", () => {
    const lines = logOf([1, check(1, "")], [2, check(1, "")], [40, check(0, "")]);
    const told = changesTold(runWith({ tests: passed }), {}, lines);
    expect(new Set(told.map(({ key }) => key)).size).toBe(3);
  });

  it("opens the changes of a step that may change files, and the chat of any other", () => {
    const told = changesTold(runWith({ build: built, review: approved }), {}, []);
    expect(told.map(({ stepId, opens }) => [stepId, opens])).toEqual([
      ["review", "chat"],
      ["build", "changes"],
    ]);
  });
});
