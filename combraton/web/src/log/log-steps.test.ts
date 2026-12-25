import { describe, expect, it } from "vite-plus/test";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { done, runAt, step, work } from "../../examples/story.ts";
import { placeOfChat, stepOptions, stepToTryAgain } from "./log-steps.ts";

describe("the list of steps over a chat", () => {
  it("names each step with who does it, and says which have no chat", () => {
    const run = runAt("", [step("read", "working")]);
    const labels = stepOptions({ runs: [run] }, run).map(({ label }) => label);
    expect(labels[0]).toMatch(/^.+ · Claude Code$/);
    expect(labels.find((label) => label.includes("Notification tests"))).toMatch(
      / · check, no chat$/,
    );
    expect(labels.filter((label) => label.endsWith("no chat yet")).length).toBeGreaterThan(0);
  });

  it("finds the run and the step that a chat belongs to, and prefers where it worked", () => {
    const second = {
      ...done,
      runId: "run-2",
      path: "second" as const,
      steps: done.steps.map((one) => ({ ...one, reused: true })),
    };
    const both = work("w", { runs: [second, done] });
    expect(placeOfChat(both, "w-chat-build")).toMatchObject({
      run: { runId: "w-run-1" },
      stepId: "build",
    });
    expect(placeOfChat(both, "another")).toBeNull();
  });
});

it("tries another plan from the last step before the first one that changes files", () => {
  expect(stepToTryAgain(pickupWorkflow)).toBe("plan");
  const steps = pickupWorkflow.steps.filter(({ id }) => id === "build");
  expect(stepToTryAgain({ ...pickupWorkflow, steps, loops: [] })).toBe("build");
  expect(stepToTryAgain({ ...pickupWorkflow, steps: [], loops: [] })).toBeNull();
});
