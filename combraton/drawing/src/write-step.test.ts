import { describe, expect, it } from "vite-plus/test";

import { command, fixture, reader, writer } from "../test/fixtures.ts";
import { checkWorkflow } from "./check.ts";
import type { Step, Workflow } from "./workflow.ts";
import {
  hasWrittenWords,
  isWrittenTwice,
  missingWords,
  putWrittenWords,
  readWrittenStep,
} from "./write-step.ts";

const drawing = (...steps: readonly Step[]): Workflow => ({
  ...fixture("sonnet-bug"),
  blanks: [],
  loops: [],
  steps,
});
const read = reader("code");
const build = writer("queue", { brief: "", after: ["code"] });
const tests = command("tests", "npm test", ["queue"]);
const empty = drawing(read, build, tests);
const problemsOf = (workflow: Workflow) => checkWorkflow(workflow, "person").problems;
const wrote = { ...build, brief: "Build the queue." };

describe("what an agent may write into a step", () => {
  it("is only the words that are missing there", () => {
    const answer = drawing(
      { ...read, brief: "Another task." },
      {
        ...wrote,
        name: "Another name",
        gives: "another thing",
        agent: "claude",
        model: "claude-opus-5-6",
        effort: "max",
        files: "reads",
        after: [],
      },
      { ...command("tests", "rm -rf build", ["queue"]) },
      command("more", "npm run more", ["tests"]),
    );
    const { workflow, canRun } = readWrittenStep(empty, "queue", answer);
    expect(workflow).toEqual(drawing(read, wrote, tests));
    expect(canRun).toBe(true);
  });

  it("is the command of a check, and the answers of a question", () => {
    const question: Step = {
      kind: "question",
      id: "ok",
      name: "Your decision",
      question: "Keep it?",
      answers: [],
      after: ["tests"],
    };
    const before = drawing(read, wrote, { ...tests, command: " " } as Step, question);
    const answers = [
      { say: "Keep it", then: "continue" },
      { say: "Stop", then: "end" },
    ] as const;
    const answer = drawing(read, wrote, tests, { ...question, question: "Really?", answers });
    const stepOf = (id: string) =>
      readWrittenStep(before, id, answer).workflow?.steps.find((step) => step.id === id);
    expect(stepOf("tests")).toEqual(tests);
    expect(stepOf("ok")).toEqual({ ...question, answers });
  });

  it("goes back when the words are still missing, or break another rule", () => {
    const rulesOf = (brief: string) =>
      readWrittenStep(empty, "queue", drawing(read, { ...wrote, brief }, tests)).problems.map(
        ({ rule, stepId }) => [rule, stepId],
      );
    expect(rulesOf(" ")).toEqual([[1, "queue"]]);
    expect(rulesOf("Build it for {{who}}.")).toEqual([[11, "queue"]]);
    expect(rulesOf("Build it. Then run npm publish.")).toEqual([[13, "queue"]]);
  });

  it("does not have to mend what is broken elsewhere", () => {
    const before = drawing({ ...read, brief: "" }, build, tests);
    const answer = drawing({ ...read, brief: "Read it." }, wrote, tests);
    const { workflow, canRun } = readWrittenStep(before, "queue", answer);
    expect(canRun).toBe(true);
    expect(problemsOf(workflow!).map(({ rule, stepId }) => [rule, stepId])).toEqual([[1, "code"]]);
  });

  it("goes back without the step, or with another kind of step", () => {
    for (const answer of [drawing(read), drawing(read, command("queue", "npm test", ["code"]))]) {
      const { workflow, canRun, problems } = readWrittenStep(empty, "queue", answer);
      expect([workflow, canRun]).toEqual([empty, false]);
      expect(problems[0]?.text).toMatch(/^The step “queue” is not in your answer/);
    }
  });
});

it("a rule that other words do not mend needs no agent at the step", () => {
  const twice = drawing(read, { ...wrote, name: read.name });
  expect(problemsOf(twice).some(({ rule }) => rule === 2)).toBe(true);
  expect(missingWords(problemsOf(twice), "queue")).toEqual([]);
  expect(missingWords(problemsOf(empty), "queue")).toHaveLength(1);
  expect(missingWords(problemsOf(empty), "code")).toEqual([]);
});

describe("words for a step that the person changed meanwhile", () => {
  const written = { before: build, after: wrote };

  it("go in beside what the person changed elsewhere in it", () => {
    const now = { ...build, name: "Build the line", effort: "high" };
    expect(isWrittenTwice(now, written)).toBe(false);
    expect(putWrittenWords(drawing(read, now, tests), written)).toEqual(
      drawing(read, { ...now, brief: wrote.brief }, tests),
    );
  });

  it("are written twice where the person wrote at the same place", () => {
    expect(isWrittenTwice({ ...build, brief: "My own words." }, written)).toBe(true);
    expect(isWrittenTwice(wrote, written)).toBe(false);
  });

  it("are known as the agent's until somebody changes them", () => {
    expect(hasWrittenWords({ ...wrote, name: "Build the line" }, written)).toBe(true);
    expect(hasWrittenWords({ ...wrote, brief: "Build it all." }, written)).toBe(false);
    expect(hasWrittenWords(build, written)).toBe(false);
  });

  it("go nowhere when the step is gone", () => {
    const gone = drawing(read, tests);
    expect(putWrittenWords(gone, written)).toEqual(gone);
  });
});
