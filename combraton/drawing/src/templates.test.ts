import { describe, expect, it } from "vite-plus/test";

import { checkWorkflow, problemsWithValues } from "./check.ts";
import { builtInTemplates } from "./templates.ts";

describe("the templates of the app", () => {
  it.each(builtInTemplates)("$templateId passes every rule, as an agent's drawing", (template) => {
    expect(checkWorkflow(template.workflow, "agent")).toEqual({
      workflow: template.workflow,
      problems: [],
      canRun: true,
    });
  });

  it.each(builtInTemplates)("$templateId can run with its own examples", ({ workflow }) => {
    const examples = Object.fromEntries(workflow.blanks.map(({ id, example }) => [id, example]));
    expect(problemsWithValues(workflow, examples)).toEqual([]);
  });

  it("have names of their own", () => {
    const ids = builtInTemplates.map(({ templateId }) => templateId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("build-then-review");
  });
});
