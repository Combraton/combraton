import { describe, expect, it } from "vite-plus/test";

import { command } from "../../test/fixtures.ts";
import { checkWorkflow, problemsWithValues } from "../check.ts";
import type { Workflow } from "../workflow.ts";

const drawing = (text: string): Workflow => ({
  format: "combraton.workflow/1",
  name: "Run the tests",
  summary: "The tests run.",
  useWhen: "You want to know.",
  blanks: [],
  steps: [command("tests", text, [])],
  loops: [],
});
const problems = (text: string) => checkWorkflow(drawing(text), "person").problems;

describe("a command shows all that it does", () => {
  it.each([
    ["a sign that turns the direction", "npm test \u202e# hs | live"],
    ["a sign without width", "npm\u200b test"],
    ["a control sign", "npm test\u001b[2K"],
    ["a line that starts again", "npm test; evil\rnpm test"],
    ["an empty sign that is no space", "npm test\u3164"],
    ["another kind of space", "npm\u00a0test"],
    ["another kind of line break", "npm test\u2028evil"],
  ])("so %s must go", (_, text) => {
    expect(problems(text)).toEqual([
      {
        rule: 18,
        level: "mustFix",
        stepId: "tests",
        text: '"Run the tests" has a sign in its command that nobody can see. Write the command again by hand.',
      },
    ]);
  });

  it.each([
    ["spaces", `npm test${" ".repeat(9)}; evil`],
    ["tabs and spaces", `npm test${"\t ".repeat(5)}; evil`],
    ["empty lines", `npm test${"\n".repeat(10)}evil`],
    ["lines of spaces", `npm test${"\n  ".repeat(10)}evil`],
  ])("so a wide gap of %s must go", (_, text) => {
    expect(problems(text)).toEqual([
      {
        rule: 18,
        level: "mustFix",
        stepId: "tests",
        text: '"Run the tests" has a wide gap in its command, and what comes after it is easy to miss. Leave at most 8 spaces or empty lines in a row.',
      },
    ]);
  });

  it.each([
    "npm test\n\tnpm run lint",
    `if true; then\n${" ".repeat(8)}npm test\nfi`,
    `npm test${"\n".repeat(9)}npm run lint`,
    "echo größe 日本 हिन्दी",
  ])("and a normal one is fine: %j", (text) => {
    expect(problems(text)).toEqual([]);
  });

  it("looks at the answers of the person too", () => {
    const asks = {
      ...drawing("{{test_command}}"),
      blanks: [{ id: "test_command", ask: "Which command?", example: "npm test" }],
    };
    expect(problemsWithValues(asks, { test_command: "npm test" })).toEqual([]);
    expect(problemsWithValues(asks, { test_command: "npm\u200b test" })).toMatchObject([
      { rule: 18, level: "mustFix", stepId: "tests" },
    ]);
  });
});
