import { describe, expect, it } from "vite-plus/test";

import { minute, runAt, step, work } from "../../examples/story.ts";
import { runReport } from "./run-report.ts";

const run = runAt("The tests failed. Codex fixes it.", [
  step("build", "working", { round: 2 }),
  step("tests", "failed", { line: "1 of 38 tests failed." }),
]);
const facts = {
  work: work("w", { goal: "Mend it for ana@example.com" }),
  run,
  lines: [
    {
      number: 7,
      at: minute(20),
      event: {
        type: "check",
        stepId: "tests",
        round: 1,
        command: "API_TOKEN=abcdefgh12345678 npm test",
        exitCode: 1,
        milliseconds: 1000,
        output: "1 failed",
        missing: 1,
        cutOff: false,
      },
    },
  ],
  output: "in /Users/ana/fernpost\n1 failed",
  versions: "Combraton 0.0.0",
  home: "/Users/ana",
} as const;

describe("the report about a whole run", () => {
  it("has every step in its order, what failed and the end of the output", () => {
    const report = runReport(facts);
    expect(report).toMatch(/1\. .+ \(Claude Code\), round 1, 3m: Finished\./);
    expect(report).toMatch(/\(Codex\), round 2: Working\./);
    expect(report).toContain("round 1:");
    expect(report).toContain("(exit 1)");
    expect(report).toContain("1 failed");
    expect(report).toContain("What the agents said is not in here.");
  });

  it("counts the steps as the drawing is read, however they were saved", () => {
    const steps = (report: string) => report.split("Steps:\n")[1]?.split("\n\n")[0];
    // The last one was saved first, as after a change that put it back.
    const [last, others] = [run.workflow.steps.slice(-1), run.workflow.steps.slice(0, -1)];
    const turned = { ...run.workflow, steps: [...last, ...others] };
    expect(steps(runReport({ ...facts, run: { ...run, workflow: turned } }))).toBe(
      steps(runReport(facts)),
    );
  });

  it("has the goal that this run was given", () => {
    const report = runReport({ ...facts, run: { ...run, goal: "Paint it red" } });
    expect(report).toContain("Goal: Paint it red\n");
  });

  it("hides secrets and who the person is", () => {
    const report = runReport(facts);
    expect(report).not.toContain("abcdefgh12345678");
    expect(report).not.toMatch(/\bana\b/);
  });
});
