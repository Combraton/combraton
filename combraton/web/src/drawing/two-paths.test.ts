import type { RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { sharedSteps, templateOf } from "./two-paths.ts";

const runsOf = (name: string): readonly [RunView, RunView] => {
  const [first, second] = works.get(name)?.runs ?? [];
  if (!first || !second) throw new Error(`There is no example "${name}" with two paths.`);
  return [first, second];
};

describe("the steps that two paths share", () => {
  const ids = (first: RunView, second: RunView) => [...sharedSteps(first, second)];
  const [first, second] = runsOf("two-paths");
  const change = (run: RunView, stepId: string, view: object): RunView => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === stepId ? { ...one, ...view } : one)),
  });

  it("are those that the second path took over, whatever their names are", () => {
    expect(ids(first, second)).toEqual(["read", "errors", "plan", "window"]);
    expect(ids(...runsOf("paths-from-start"))).toEqual([]);
  });

  it("are no longer shared once a path does one of them again, nor what comes after it", () => {
    expect(ids(first, change(second, "plan", { reused: false }))).toEqual(["read", "errors"]);
    expect(ids(change(first, "plan", { state: "working" }), second)).toEqual(["read", "errors"]);
    const later = { startedAt: "2026-12-24T11:30:00.000Z" };
    expect(ids(change(first, "window", later), second)).toEqual(["read", "errors", "plan"]);
  });

  it("hold the chat that a piece of work began in, which has no times", () => {
    const chat = { startedAt: null, endedAt: null, reused: true };
    expect(ids(change(first, "read", chat), second)).toContain("read");
  });
});

describe("the drawing that a template keeps", () => {
  const [first, second] = runsOf("paths-other-drawing");
  const draft = { ...first.workflow, name: "With {{blank}}" };

  it("is the drawing of the work with its blanks, where both paths have the same", () => {
    const same = { ...second, workflow: first.workflow };
    for (const runs of [[first], [first, same]]) {
      const kept = templateOf({ workflow: draft, runs }, runs.at(-1) ?? first);
      expect(kept).toEqual({ workflow: draft, whose: null });
    }
  });

  it("is that of the path on the screen, where they differ", () => {
    const work = { workflow: draft, runs: [first, second] };
    expect(templateOf(work, first)).toEqual({ workflow: draft, whose: "first" });
    expect(templateOf(work, second)).toEqual({ workflow: second.workflow, whose: "second" });
    // Whatever the order in which the runs come.
    const turned = { workflow: draft, runs: [second, first] };
    expect(templateOf(turned, second)).toEqual({ workflow: second.workflow, whose: "second" });
  });
});
