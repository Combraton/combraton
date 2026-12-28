import { type AgentStep, type Workflow, WORKFLOW_FORMAT } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import { clashWords } from "./clash-words.ts";

const step = (id: string, name: string, more: Partial<AgentStep> = {}): AgentStep => ({
  kind: "agent",
  id,
  name,
  after: [],
  agent: "claude",
  brief: "Do it.",
  gives: "the work",
  files: "changes",
  ...more,
});

const drawing = (...steps: readonly AgentStep[]) => {
  const workflow: Workflow = {
    format: WORKFLOW_FORMAT,
    name: "Fees",
    summary: "",
    useWhen: "",
    blanks: [],
    steps,
    loops: [],
  };
  return { workflow, values: {} };
};

const nameOfModel = (_agent: string, model: string) =>
  model === "claude-sonnet-5-6" ? "Claude Sonnet 5.6" : model;

describe("the words of a clash", () => {
  const mine = drawing(step("plan", "Plan it"), step("build", "Build it"));

  it("says the name of a model, not its id", () => {
    const theirs = drawing(
      step("plan", "Plan it"),
      step("build", "Build it", { model: "claude-sonnet-5-6" }),
    );
    const clash = { of: "step", stepId: "build", field: "model" } as const;
    expect(clashWords(clash, mine, theirs, nameOfModel)).toMatchObject({
      what: "The model of “Build it” was changed elsewhere too.",
      theirs: "Claude Sonnet 5.6",
    });
    expect(clashWords(clash, theirs, mine, nameOfModel).theirs).toBe("The usual one");
  });

  it("says the names of the steps that a step comes after", () => {
    const theirs = drawing(step("plan", "Plan it"), step("build", "Build it", { after: ["plan"] }));
    const clash = { of: "arrows", stepIds: ["build"] } as const;
    expect(clashWords(clash, mine, theirs, nameOfModel)).toMatchObject({
      what: "What “Build it” comes after was changed elsewhere too.",
      theirs: "“Build it” comes after: Plan it",
    });
  });
});
