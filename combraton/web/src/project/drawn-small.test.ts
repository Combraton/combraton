import type { SmallRun } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { drawnSmall } from "./drawn-small.ts";

const workflow: SmallRun["workflow"] = {
  steps: [
    { id: "plan", kind: "agent", after: [] },
    { id: "build", kind: "agent", after: ["plan"] },
    { id: "tests", kind: "check", after: ["build"] },
  ],
  loops: [{ from: "tests", backTo: "build" }],
};

type Step = SmallRun["steps"][number];
const step = (stepId: string, state: Step["state"], change: Partial<Step> = {}): Step => ({
  stepId,
  state,
  proved: false,
  reused: false,
  startedAt: "2026-12-24T10:00:00.000Z",
  ...change,
});
const run = (steps: readonly Step[], change: Partial<SmallRun> = {}): SmallRun => ({
  path: "first",
  startedAt: "2026-12-24T09:00:00.000Z",
  workflow,
  steps,
  ...change,
});

describe("drawnSmall", () => {
  it("draws a draft without a colour, and nothing where there is no drawing", () => {
    const drawn = drawnSmall({ workflow, runs: [] });
    expect(drawn?.steps.map(({ id, tone }) => [id, tone])).toEqual([
      ["plan", null],
      ["build", null],
      ["tests", null],
    ]);
    expect(drawn?.loops).toEqual(workflow.loops);
    expect(drawnSmall({ workflow: null, runs: [] })).toBeNull();
  });

  it("colours each step as it is, and green only where a command passed", () => {
    const steps = [step("plan", "done"), step("build", "working"), step("tests", "waiting")];
    const tones = (states: readonly Step[]) =>
      drawnSmall({ workflow: null, runs: [run(states)] })?.steps.map(({ tone }) => tone);
    expect(tones(steps)).toEqual(["done", "working", null]);
    expect(
      tones([
        step("plan", "needsYou"),
        step("build", "failed"),
        step("tests", "done", { proved: true }),
      ]),
    ).toEqual(["needsYou", "failed", "proved"]);
  });

  it("draws two paths as one, with each step once that both share", () => {
    const first = run([step("plan", "done"), step("build", "done"), step("tests", "failed")]);
    const second = run(
      [step("plan", "done", { reused: true }), step("build", "working"), step("tests", "waiting")],
      { path: "second", startedAt: "2026-12-24T12:00:00.000Z" },
    );
    const drawn = drawnSmall({ workflow: null, runs: [first, second] });
    expect(drawn?.steps.map(({ id, after, tone }) => [id, after, tone])).toEqual([
      ["plan", [], "done"],
      ["first:build", ["plan"], "done"],
      ["first:tests", ["first:build"], "failed"],
      ["second:build", ["plan"], "working"],
      ["second:tests", ["second:build"], null],
    ]);
    expect(drawn?.loops).toEqual([
      { from: "first:tests", backTo: "first:build" },
      { from: "second:tests", backTo: "second:build" },
    ]);
  });
});
