import { describe, expect, it } from "vite-plus/test";

import { changeStep, command, question, reader } from "../../test/fixtures.ts";
import { checkWorkflow } from "../check.ts";
import { fixProblem } from "../fix.ts";
import type { Workflow } from "../workflow.ts";

const written: Workflow = {
  format: "combraton.workflow/1",
  name: "Run the tests",
  summary: "The tests run.\nTwice.",
  useWhen: "You want to know.\nOr not.",
  blanks: [],
  steps: [
    { ...reader("code"), brief: "Read it.\nAll of it." },
    command("tests", "npm ci\nnpm test", ["code"]),
    question("keep", ["tests"]),
  ],
  loops: [],
};
const drawing = changeStep(written, "keep", { question: "Keep it?\nReally?" });
const problems = (workflow: Workflow) => checkWorkflow(workflow, "person").problems;
const found = (stepId: string | null, whose: string, what: string) => ({
  rule: 18,
  level: "look",
  stepId,
  text: `${whose} has a line break in ${what}. Write it on one line.`,
});

describe("names and answers stand on one line", () => {
  it("leaves briefs, questions, commands and summaries their lines", () => {
    expect(problems(drawing)).toEqual([]);
  });

  it.each(["\n", "\r", "\u2028", "\u2029", "\u0085"])("tells of %j", (breaks) => {
    const name = `Run the${breaks}tests`;
    expect(problems({ ...drawing, name })).toEqual([found(null, "The drawing", "its name")]);
    expect(problems(changeStep(drawing, "tests", { name }))).toEqual([
      expect.objectContaining({ rule: 18, stepId: "tests" }),
    ]);
  });

  it("names the step, on one line, and says where", () => {
    const named = changeStep(drawing, "tests", { name: "Run the\ntests" });
    expect(problems(named)).toEqual([found("tests", "“Run the tests”", "its name")]);
    const answers = [
      { say: "Yes\nplease", then: "continue" as const },
      { say: "No\nthanks", then: "end" as const },
    ];
    expect(problems(changeStep(drawing, "keep", { answers }))).toEqual([
      found("keep", "“Decide on keep”", "an answer"),
      found("keep", "“Decide on keep”", "an answer"),
    ]);
  });

  it("sends an agent back, and lets a person and a file run", () => {
    const named = { ...drawing, name: "Run the\ntests" };
    expect(checkWorkflow(named, "person").canRun).toBe(true);
    const asked = checkWorkflow(named, "agent");
    expect(asked.canRun).toBe(false);
    expect(asked.problems).toEqual([
      { ...found(null, "The drawing", "its name"), level: "mustFix" },
    ]);
  });

  it("is mended by Fix: each break becomes one space", () => {
    const answers = [
      { say: "Yes \r\n\n please", then: "continue" as const },
      { say: "No\u2028thanks\n", then: "end" as const },
    ];
    let broken = changeStep(drawing, "keep", { answers });
    broken = changeStep({ ...broken, name: "Run the\ntests" }, "tests", { name: "Run\u0085it" });
    for (const problem of problems(broken)) {
      broken = fixProblem(broken, problem) ?? broken;
    }
    expect(problems(broken)).toEqual([]);
    expect(broken.name).toBe("Run the tests");
    expect(broken.steps.map((step) => step.name)).toContain("Run it");
    expect(broken.steps.flatMap((step) => (step.kind === "question" ? step.answers : []))).toEqual([
      { say: "Yes please", then: "continue" },
      { say: "No thanks", then: "end" },
    ]);
  });
});
