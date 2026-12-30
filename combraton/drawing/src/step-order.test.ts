import { expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { reader } from "../test/fixtures.ts";
import { checkWorkflow } from "./check.ts";
import type { Workflow } from "./workflow.ts";

const saved = (...steps: Workflow["steps"]): Workflow => ({
  ...example.workflow,
  loops: [],
  steps,
});
const said = (input: unknown) => checkWorkflow(input, "person").problems.map(({ text }) => text);

it("counts a step without a name where it stands in the drawing, not where it was saved", () => {
  const last = { ...reader("last", ["first"]), name: "" };
  const drawing = saved(last, reader("first"));
  expect(said(drawing)).toContain("Step 2 has no name.");
  expect(said({ ...drawing, steps: drawing.steps.toReversed() })).toContain("Step 2 has no name.");
});

it("says that it counts in the list where nothing can be drawn", () => {
  const drawing = saved(reader("last", ["first"]), reader("first"));
  const [last, first] = drawing.steps;
  expect(said({ ...drawing, steps: ["words", first] })).toEqual([
    "Step 1 of the list is not written as a step.",
  ]);
  expect(said({ ...drawing, steps: [{ ...last, name: "", kind: "other" }, first] })).toEqual([
    "Step 1 of the list is not an agent, a review, a check or a question.",
  ]);
});
