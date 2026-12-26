// The drawings that three real models made on their first try for six goals, as they wrote them.
import haikuBug from "../fixtures/haiku-bug.json" with { type: "json" };
import haikuFeature from "../fixtures/haiku-feature.json" with { type: "json" };
import haikuRelease from "../fixtures/haiku-release.json" with { type: "json" };
import haikuResearch from "../fixtures/haiku-research.json" with { type: "json" };
import haikuTemplate from "../fixtures/haiku-template.json" with { type: "json" };
import haikuTwoparts from "../fixtures/haiku-twoparts.json" with { type: "json" };
import lunaBug from "../fixtures/luna-bug.json" with { type: "json" };
import lunaFeature from "../fixtures/luna-feature.json" with { type: "json" };
import lunaRelease from "../fixtures/luna-release.json" with { type: "json" };
import lunaResearch from "../fixtures/luna-research.json" with { type: "json" };
import lunaTemplate from "../fixtures/luna-template.json" with { type: "json" };
import lunaTwoparts from "../fixtures/luna-twoparts.json" with { type: "json" };
import sonnetBug from "../fixtures/sonnet-bug.json" with { type: "json" };
import sonnetFeature from "../fixtures/sonnet-feature.json" with { type: "json" };
import sonnetRelease from "../fixtures/sonnet-release.json" with { type: "json" };
import sonnetResearch from "../fixtures/sonnet-research.json" with { type: "json" };
import sonnetTemplate from "../fixtures/sonnet-template.json" with { type: "json" };
import sonnetTwoparts from "../fixtures/sonnet-twoparts.json" with { type: "json" };
import { checkWorkflow } from "../src/check.ts";
import type { AgentStep, Step, Workflow } from "../src/workflow.ts";

/** The name and the unread content of each file in `fixtures/`. */
export const fixtures: ReadonlyArray<readonly [name: string, input: unknown]> = [
  ["haiku-bug", haikuBug],
  ["haiku-feature", haikuFeature],
  ["haiku-release", haikuRelease],
  ["haiku-research", haikuResearch],
  ["haiku-template", haikuTemplate],
  ["haiku-twoparts", haikuTwoparts],
  ["luna-bug", lunaBug],
  ["luna-feature", lunaFeature],
  ["luna-release", lunaRelease],
  ["luna-research", lunaResearch],
  ["luna-template", lunaTemplate],
  ["luna-twoparts", lunaTwoparts],
  ["sonnet-bug", sonnetBug],
  ["sonnet-feature", sonnetFeature],
  ["sonnet-release", sonnetRelease],
  ["sonnet-research", sonnetResearch],
  ["sonnet-template", sonnetTemplate],
  ["sonnet-twoparts", sonnetTwoparts],
];

/** One fixture as a drawing. */
export function fixture(name: string): Workflow {
  const input = fixtures.find(([other]) => other === name)?.[1];
  const { workflow } = checkWorkflow(input, "agent");
  if (workflow === null) throw new Error(`${name} is not a drawing`);
  return workflow;
}

/** An agent that changes files, with what a test wants different. */
export const writer = (id: string, change: Partial<AgentStep> = {}): AgentStep => ({
  kind: "agent",
  id,
  name: `Change the ${id}`,
  agent: "codex",
  files: "changes",
  brief: "Do it.",
  gives: "the change",
  after: [],
  ...change,
});

/** An agent that only reads. */
export const reader = (id: string, after: readonly string[] = []): AgentStep =>
  writer(id, { name: `Read the ${id}`, files: "reads", gives: "what is there", after });

/** A step that runs a command. */
export const command = (id: string, text: string, after: readonly string[]): Step => ({
  kind: "check",
  id,
  name: `Run the ${id}`,
  command: text,
  after,
});

/** A question with two answers. */
export const question = (id: string, after: readonly string[]): Step => ({
  kind: "question",
  id,
  name: `Decide on ${id}`,
  question: "Go on?",
  answers: [
    { say: "Yes", then: "continue" },
    { say: "No", then: "end" },
  ],
  after,
});

/** The same drawing with one step changed. */
export const changeStep = (workflow: Workflow, id: string, change: Partial<Step>): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) => (step.id === id ? ({ ...step, ...change } as Step) : step)),
});

/** The same drawing with more steps at its end. */
export const addSteps = (workflow: Workflow, ...steps: readonly Step[]): Workflow => ({
  ...workflow,
  steps: [...workflow.steps, ...steps],
});
