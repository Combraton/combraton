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
    expect(ids).toEqual([
      "build-then-review",
      "build-a-feature",
      "fix-a-bug",
      "research-a-decision",
    ]);
  });

  it("show a bug with the same command that ran before and proves its end", () => {
    const steps = builtInTemplates.find(({ templateId }) => templateId === "fix-a-bug")?.workflow
      .steps;
    const commands = steps?.flatMap((step) => (step.kind === "check" ? [step.command] : []));
    expect(commands).toEqual(["{{test_command}}", "! ({{test_command}}\n)", "{{test_command}}"]);
    // A comment sign in the answer would otherwise swallow the bracket.
    expect(steps?.[0]).toMatchObject({ kind: "check", after: [] });
  });

  it("change no file to research a decision", () => {
    const research = builtInTemplates.find((one) => one.templateId === "research-a-decision");
    const files = research?.workflow.steps.flatMap((step) => ("files" in step ? [step.files] : []));
    expect(files).toEqual(["reads", "reads", "reads"]);
  });
});
