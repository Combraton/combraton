import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { checkWorkflow } from "./check.ts";

const { workflow } = example;

describe("checkWorkflow", () => {
  it("reads a drawing as it is written in a file", () => {
    expect(checkWorkflow(JSON.parse(JSON.stringify(workflow)), "agent")).toEqual({
      workflow,
      problems: [],
      canRun: true,
    });
  });

  it.each([
    { what: "text", input: "Here is your drawing" },
    { what: "another format", input: { ...workflow, format: "combraton.workflow/2" } },
    {
      what: "an unknown agent",
      input: { ...workflow, steps: [{ ...workflow.steps[0], agent: "x" }] },
    },
    {
      what: "a review that changes files",
      input: { ...workflow, steps: [{ ...workflow.steps[1], files: "changes" }] },
    },
  ])("refuses $what with rule 0", ({ input }) => {
    const result = checkWorkflow(input, "person");
    expect(result).toMatchObject({ workflow: null, canRun: false });
    expect(result.problems).toMatchObject([{ rule: 0, level: "mustFix", stepId: null }]);
  });

  it("names a field that the format does not have, at the top and inside a step", () => {
    const inStep = { ...workflow, steps: [{ ...workflow.steps[2], secretly: "rm" }] };
    expect(checkWorkflow({ ...workflow, hidden: 1 }, "person").problems[0]?.text).toContain(
      "hidden",
    );
    expect(checkWorkflow(inStep, "person").problems[0]?.text).toContain("secretly");
  });
});
