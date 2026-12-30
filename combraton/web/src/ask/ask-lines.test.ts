// What the chat says of the run between its lines: only what is so.
import { expect, it } from "vite-plus/test";

import { done, minute, runAt, step } from "../../examples/story.ts";
import { runLinesOf } from "./ask-lines.tsx";

const saidOf = (run: Parameters<typeof runLinesOf>[0]) => runLinesOf(run).map(({ said }) => said);
const ended = { state: "ended", endedAt: minute(40) } as const;

it("says how a run ended, and that a step was left out only when one was", () => {
  expect(saidOf(null)).toEqual([]);
  expect(saidOf(runAt("", [step("build", "working")]))).toEqual(["The run began."]);
  expect(saidOf(done)).toEqual(["The run began.", "The run finished."]);
  expect(saidOf(runAt("", [step("build", "stopped")], ended))).toEqual([
    "The run began.",
    "The run ended before its last step.",
  ]);
  // Its last step ran and failed, and then the person ended the run.
  const last = done.steps.at(-1)!.stepId;
  expect(saidOf(runAt("", [step(last, "failed")], ended))).toEqual([
    "The run began.",
    "The run ended.",
  ]);
});
