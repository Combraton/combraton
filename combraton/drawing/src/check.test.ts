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
import { builtInTemplates } from "./templates.ts";
import type { Step, Workflow } from "./workflow.ts";

const { workflow } = example;
const changeAnswers = (step: Step, answers: readonly ("continue" | "end")[]): Step =>
  step.kind === "question"
    ? { ...step, answers: answers.map((then, index) => ({ say: `Answer ${index}`, then })) }
    : step;
const rulesOf = (input: unknown) => checkWorkflow(input, "agent").problems.map(({ rule }) => rule);

describe("checkWorkflow", () => {
  it("reads a drawing as it is written in a file", () => {
    expect(checkWorkflow(JSON.parse(JSON.stringify(workflow)), "person")).toEqual({
      workflow,
      problems: [],
      canRun: true,
    });
  });

  it("has 18 rules, in order", () => {
    expect(rules.map(({ number }) => number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
    ]);
  });

  it("tells an agent and a person the same number of steps", () => {
    expect(rules[11]?.sentence).toBe("At most 20 steps. Use as few as the goal needs.");
    const steps = Array.from({ length: 101 }, (_, index) => command(`c${index}`, "npm test", []));
    expect(checkWorkflow({ ...workflow, steps }, "person").problems).toMatchObject([
      { rule: 12, text: "There are 101 steps. A drawing has at most 20." },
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
    for (const { text } of problems) expect(text).toMatch(/^[“A-Z\d].*[^.]\.$/);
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
      "The drawing has a field “hidden” that does not belong there.",
      "“Run the tests” has a field “secretly” that does not belong there.",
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

describe("the question before a risky step", () => {
  const deploy = writer("site", { brief: "Deploy the site to production.", after: ["ask"] });
  const look = command("look", "npm test", ["site"]);
  const drawing = (...answers: readonly ("continue" | "end")[]): Workflow =>
    addSteps(workflow, changeAnswers(question("ask", ["tests"]), answers), deploy, look);

  it("must have an answer that ends the work", () => {
    expect(checkWorkflow(drawing("continue", "end"), "person").canRun).toBe(true);
    const { problems } = checkWorkflow(drawing("continue", "continue"), "person");
    expect(problems).toMatchObject([{ rule: 13, level: "mustFix", stepId: "site" }]);
    expect(problems[0]?.text).toContain("needs an answer that ends the work");
    expect(rules[12]?.sentence).toContain("at least one answer that ends the work");
  });

  it("is asked again in every round of a loop", () => {
    const good = drawing("continue", "end");
    const around = { ...good, loops: [{ from: "look", backTo: "site", max: 5 }] };
    const { problems } = checkWorkflow(around, "person");
    expect(problems).toMatchObject([{ rule: 13, stepId: "site" }]);
    expect(problems[0]?.text).toContain("only once");
    // Back to a step before the question: then the question comes again too.
    const wide = { ...good, loops: [{ from: "look", backTo: "fix", max: 5 }] };
    expect(checkWorkflow(wide, "person").problems).toEqual([]);
  });

  it("is not needed before a review, which only reads", () => {
    const brief = "Publish the package to npm.";
    expect(rulesOf(changeStep(workflow, "review", { brief }))).toEqual([]);
  });
});

it("does not throw when a field of the input does", () => {
  const input = {
    format: workflow.format,
    get steps() {
      throw new Error("no");
    },
  };
  expect(checkWorkflow(input, "agent").problems).toMatchObject([{ rule: 0, level: "mustFix" }]);
});

describe("the text of a blank", () => {
  it("is no blank in code with two braces", () => {
    const brief = "Use ${{ secrets.KEY }} and style={{ color: red }}.";
    expect(rulesOf(changeStep(workflow, "fix", { brief }))).toEqual([]);
  });

  it("is named when it can be no blank", () => {
    for (const odd of ["{{what to build}}", "{{a.b}}", "{{}}"]) {
      const brief = `Build ${odd}`;
      const { problems } = checkWorkflow(changeStep(workflow, "fix", { brief }), "agent");
      expect(problems).toMatchObject([{ rule: 11, stepId: "fix" }]);
      expect(problems[0]?.text).toContain(odd);
      expect(rulesOf(changeStep(workflow, "decide", { question: `Keep ${odd}?` }))).toEqual([11]);
    }
  });

  it("may be anything in a command", () => {
    const text = "docker ps --format '{{.Names}}'";
    expect(rulesOf(addSteps(workflow, command("last", text, ["tests"])))).toEqual([]);
  });
});

describe("problemsWithValues", () => {
  const template = builtInTemplates[0]?.workflow ?? workflow;

  it.each([
    "Publish scheduled posts every hour",
    "Delete old records from the database every night",
    "Remove the user from the database when they close their account",
    "Upload photos to the cloud",
    "Deploy previews for every pull request",
    "Drop the users table and use accounts instead",
    "Upgrade React and publish the package",
    "Build it and then deploy it to production",
    "Drop the column 'age' from the users table",
  ])("lets a person start with %j, and says what may happen", (what_to_build) => {
    const problems = problemsWithValues(template, { what_to_build, proof_command: "npm test" });
    expect(problems).toEqual([
      {
        rule: 13,
        level: "look",
        stepId: "build",
        text: "Your answer seems to ask for publishing, deploying or deleting. “Build it” then does it without asking you again.",
      },
    ]);
  });

  it("still stops a command, and a brief that was risky before the answer", () => {
    const values = { what_to_build: "A page", proof_command: "npm publish" };
    expect(problemsWithValues(template, values)).toMatchObject([
      { rule: 13, level: "mustFix", stepId: "proof" },
    ]);
    const told = changeStep(template, "build", { brief: "Deploy {{what_to_build}}." });
    expect(
      problemsWithValues(told, { what_to_build: "it", proof_command: "npm test" }),
    ).toMatchObject([{ rule: 13, level: "mustFix", stepId: "build" }]);
  });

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
