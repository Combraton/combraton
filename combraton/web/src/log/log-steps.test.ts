import type { StepView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { done, runAt, step, work } from "../../examples/story.ts";
import { earlierTryOf, placeOfChat, stepOptions, wayToTryAgain } from "./log-steps.ts";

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

  it("finds the step of an earlier try in what the runs tell of their chats", () => {
    const chat = { stepId: "build", chatId: "first-try", from: "", to: "" };
    const logs = [
      { runId: "run-1", chats: [chat] },
      { runId: "run-2", chats: [] },
    ];
    expect(earlierTryOf(logs, "first-try")).toEqual({ runId: "run-1", stepId: "build" });
    expect(earlierTryOf(logs, "another")).toBeNull();
  });
});

describe("the way to another plan", () => {
  const run = (states: Readonly<Record<string, StepView["state"]>>, ids = Object.keys(states)) => ({
    workflow: {
      ...pickupWorkflow,
      steps: pickupWorkflow.steps.filter(({ id }) => ids.includes(id)),
      loops: [],
    },
    steps: Object.entries(states).map(([stepId, state]) => step(stepId, state)),
  });

  it("goes on from the plan, so that everything after it is done anew", () => {
    const all = Object.fromEntries(pickupWorkflow.steps.map(({ id }) => [id, "done"] as const));
    expect(wayToTryAgain(run(all))).toMatchObject({ kind: "branch", step: { id: "plan" } });
  });

  it("does the build again where no step plans it, and a plan that did not come to its end", () => {
    const again = { kind: "redo", step: { id: "build" } };
    expect(wayToTryAgain(run({ build: "done", review: "done" }))).toMatchObject(again);
    expect(wayToTryAgain(run({ build: "failed" }))).toMatchObject(again);
    const planned = run({ plan: "stopped", window: "waiting", build: "waiting" });
    expect(wayToTryAgain(planned)).toMatchObject({ kind: "redo", step: { id: "plan" } });
  });

  it("is nowhere while that step has not run, or when no agent works", () => {
    expect(wayToTryAgain(run({ build: "waiting" }))).toBeNull();
    expect(wayToTryAgain(run({}))).toBeNull();
  });
});
