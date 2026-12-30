import { describe, expect, it } from "@effect/vitest";

import { changedSteps } from "./changed-steps.ts";
import type { Step, Workflow } from "./workflow.ts";

const check = (id: string, command = "npm test"): Step => ({
  kind: "check",
  id,
  name: id,
  command,
  after: [],
});
const drawing = (steps: readonly Step[], loops: Workflow["loops"] = []): Workflow => ({
  format: "combraton.workflow/1",
  name: "Checks",
  summary: "Two checks.",
  useWhen: "Always.",
  blanks: [],
  steps,
  loops,
});
const says = (...how: Parameters<typeof changedSteps>) =>
  changedSteps(...how).map(({ what, step }) => `${what} ${step.id}`);

describe("the steps of a change", () => {
  const before = drawing([check("one"), check("two")]);

  it("are none when nothing is different", () => {
    expect(says(before, drawing([check("one"), check("two")]))).toEqual([]);
  });

  it("are the added, the changed and, at the end, the removed ones", () => {
    const after = drawing([check("new"), check("two", "npm run all")]);
    expect(says(before, after)).toEqual(["added new", "changed two", "removed one"]);
  });

  it("have one with another loop, and one whose text only reads differently", () => {
    const looped = drawing(before.steps, [{ from: "two", backTo: "one", max: 2 }]);
    expect(says(before, looped)).toEqual(["changed two"]);
    expect(says(before, before, ["one"])).toEqual(["changed one"]);
  });
});
