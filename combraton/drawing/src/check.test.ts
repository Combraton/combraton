import { describe, expect, it } from "vite-plus/test";

import { firstDamages } from "../test/damages.ts";
import { moreDamages } from "../test/more-damages.ts";
import { example } from "../test/examples.ts";
import {
  addSteps,
  changeStep,
  command,
  fixture,
  fixtures,
  question,
  writer,
} from "../test/fixtures.ts";
import { checkWorkflow, problemsWithValues } from "./check.ts";
import { rules } from "./rules.ts";

const { workflow } = example;
const rulesOf = (input: unknown) => checkWorkflow(input, "agent").problems.map(({ rule }) => rule);

describe("checkWorkflow", () => {
  it("reads a drawing as it is written in a file", () => {
    expect(checkWorkflow(JSON.parse(JSON.stringify(workflow)), "person")).toEqual({
      workflow,
      problems: [],
      canRun: true,
    });
  });

  it("has 17 rules, in order", () => {
    expect(rules.map(({ number }) => number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
    ]);
  });

  it("lets all 18 real drawings run, and finds one hard name or text in two of them", () => {
    expect(fixtures).toHaveLength(18);
    const asPerson = fixtures.map(([, input]) => checkWorkflow(input, "person"));
    expect(asPerson.map(({ canRun }) => canRun)).toEqual(fixtures.map(() => true));
    const asAgent = fixtures.map(([name, input]) => [name, checkWorkflow(input, "agent").problems]);
    expect(asAgent.filter(([, problems]) => problems?.length !== 0)).toMatchObject([
      ["haiku-template", [{ rule: 15, stepId: "read" }]],
      ["haiku-twoparts", [{ rule: 16, stepId: "read_admin" }]],
    ]);
  });

  it.each([...firstDamages, ...moreDamages])("finds $what", ({ input, rule, stepId }) => {
    const { problems, canRun } = checkWorkflow(input, "agent");
    expect(canRun).toBe(false);
    expect(problems.map((problem) => [problem.rule, problem.stepId])).toContainEqual([
      rule,
      stepId,
    ]);
    for (const { text } of problems) expect(text).toMatch(/^["A-Z\d].*[^.]\.$/);
  });

  it("only gives a hint when a person's drawing is hard to read", () => {
    const result = checkWorkflow({ ...workflow, summary: "" }, "person");
    expect(result).toMatchObject({ canRun: true, problems: [{ rule: 14, level: "look" }] });
  });

  it("finds the same problems again in the drawing that it gives back", () => {
    for (const { input } of [...firstDamages, ...moreDamages]) {
      const { workflow: read, problems } = checkWorkflow(input, "agent");
      if (read !== null) expect(checkWorkflow(read, "agent").problems).toEqual(problems);
    }
  });

  it("names the field that does not belong there", () => {
    const steps = [{ ...workflow.steps[2], secretly: "rm" }];
    const { problems } = checkWorkflow({ ...workflow, steps, hidden: 1 }, "person");
    expect(problems.map(({ text }) => text)).toEqual([
      'The drawing has a field "hidden" that does not belong there.',
      '"Run the tests" has a field "secretly" that does not belong there.',
    ]);
  });

  it.each([
    "Here is your drawing",
    null,
    undefined,
    7,
    [],
    {},
    { format: "combraton.workflow/2", steps: [] },
    { format: "combraton.workflow/1" },
    { format: "combraton.workflow/1", steps: { length: 3 } },
  ])("refuses %j with rule 0", (input) => {
    const result = checkWorkflow(input, "person");
    expect(result).toMatchObject({ workflow: null, canRun: false });
    expect(result.problems).toMatchObject([{ rule: 0, level: "mustFix", stepId: null }]);
  });

  it("survives steps, answers and loops that are anything", () => {
    const things = [
      null,
      1,
      "a",
      [],
      [[]],
      {},
      { id: {} },
      { kind: "agent" },
      { kind: "constructor" },
    ];
    for (const thing of things) {
      const steps = [
        thing,
        { ...workflow.steps[3], answers: [thing] },
        { ...workflow.steps[0], after: thing },
      ];
      const input = { ...workflow, name: thing, blanks: [thing], loops: [thing], steps };
      expect(checkWorkflow(input, "agent").canRun).toBe(false);
    }
  });
});

describe("a risky step", () => {
  const release = fixture("haiku-release");

  it("passes straight after a question", () => {
    expect(rulesOf(release)).toEqual([]);
    const brief = "Publish the package to npm.";
    const told = addSteps(
      release,
      writer("site", { brief, after: ["ask"] }),
      question("ask", ["publish"]),
    );
    expect(rulesOf(addSteps(told, command("look", "npm test", ["site"])))).toEqual([]);
  });

  it("passes as a dry run, or when it only cleans its own folder", () => {
    for (const text of ["npm publish --dry-run", "rm -rf dist && npm run build"]) {
      expect(rulesOf(addSteps(workflow, command("last", text, ["tests"])))).toEqual([]);
    }
    expect(rulesOf(addSteps(workflow, command("last", "rm -rf ~/x", ["tests"])))).toEqual([13]);
  });

  it("is not a normal piece of work", () => {
    for (const brief of [
      "Delete the unused function.",
      "Remove the old file.",
      "Do not publish anything.",
      "Write the release notes.",
    ]) {
      expect(rulesOf(changeStep(workflow, "fix", { brief }))).toEqual([]);
    }
  });
});

describe("problemsWithValues", () => {
  it("has none when every blank has an answer", () => {
    expect(problemsWithValues(workflow, { test_command: "npm test" })).toEqual([]);
  });

  it("asks again for a blank that is empty, at the step that needs it", () => {
    for (const values of [{}, { test_command: "  " }, { other: "npm test" }]) {
      expect(problemsWithValues(workflow, values)).toEqual([
        {
          rule: 11,
          level: "mustFix",
          stepId: "tests",
          text: "This still needs your answer: Which command runs the tests?",
        },
      ]);
    }
  });

  it("finds a command that publishes, although the drawing did not show it", () => {
    expect(problemsWithValues(workflow, { test_command: "npm publish" })).toMatchObject([
      { rule: 13, stepId: "tests" },
    ]);
  });

  it("does not take a person's own {{x}} for a blank", () => {
    expect(problemsWithValues(workflow, { test_command: "echo {{x}}" })).toEqual([]);
  });
});
