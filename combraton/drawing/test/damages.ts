// Every kind of damage a drawing can have, with the rule and the step that must be named.
import type { RuleId } from "../src/check.ts";
import type { Step, Workflow } from "../src/workflow.ts";
import { addSteps, changeStep, command, fixture, reader, writer } from "./fixtures.ts";

/** read_backend and read_admin, then build, then review and tests, then decide. */
export const good = fixture("sonnet-twoparts");

/** One damaged drawing. `input` may be no Workflow any more, as an agent's answer may be. */
export interface Damage {
  readonly what: string;
  readonly rule: RuleId;
  readonly stepId: string | null;
  readonly input: unknown;
  /** The small edit that mends it exists. */
  readonly canMend?: boolean;
}

/** The good drawing with a step written in a way that the format may not know. */
export const withStep = (id: string, change: object): unknown => ({
  ...good,
  steps: good.steps.map((step) => (step.id === id ? { ...step, ...change } : step)),
});

/** A drawing with one field of a step left out. */
export const without = (workflow: Workflow, id: string, field: string): unknown => ({
  ...workflow,
  steps: workflow.steps.map((step) =>
    step.id === id
      ? Object.fromEntries(Object.entries(step).filter(([name]) => name !== field))
      : step,
  ),
});
/** The good drawing with its first loop changed. */
export const loop = (change: object): unknown => ({
  ...good,
  loops: [{ ...good.loops[0], ...change }],
});
/** A drawing of only these steps. */
export const alone = (...steps: readonly Step[]): Workflow => ({
  ...good,
  blanks: [],
  loops: [],
  steps,
});
const longName = "Read every single file in the backend";
/** The good drawing with more steps. */
export const add = (...steps: readonly Step[]) => addSteps(good, ...steps);

/** The 18 kinds that the first version of the checker was tested with. */
export const firstDamages: readonly Damage[] = [
  {
    what: "an empty brief",
    rule: 1,
    stepId: "build",
    input: changeStep(good, "build", { brief: " " }),
  },
  {
    what: "two steps with one name",
    rule: 2,
    stepId: "read_admin",
    input: changeStep(good, "read_admin", { name: "Trace message failures" }),
    canMend: true,
  },
  {
    what: "an arrow to nowhere",
    rule: 3,
    stepId: "review",
    input: changeStep(good, "review", { after: ["build", "ghost"] }),
    canMend: true,
  },
  {
    what: "a circle",
    rule: 4,
    stepId: "read_backend",
    input: changeStep(good, "read_backend", { after: ["decide"] }),
  },
  { what: "a loop from an agent", rule: 6, stepId: "build", input: loop({ from: "build" }) },
  {
    what: "a loop without a limit",
    rule: 7,
    stepId: "review",
    input: loop({ max: undefined }),
    canMend: true,
  },
  {
    what: "two writers at once",
    rule: 8,
    stepId: "extra",
    input: add(
      writer("extra", { after: ["read_backend"] }),
      command("check", "npm test", ["extra"]),
    ),
    canMend: true,
  },
  {
    what: "a change that nothing checks",
    rule: 9,
    stepId: "late",
    input: add(writer("late", { after: ["decide"] })),
    canMend: true,
  },
  {
    what: "a question with one answer",
    rule: 10,
    stepId: "decide",
    input: changeStep(good, "decide", { answers: [{ say: "Yes", then: "continue" }] }),
  },
  {
    what: "answers that lead nowhere",
    rule: 10,
    stepId: "decide",
    input: withStep("decide", { answers: ["yes", "no"] }),
  },
  {
    what: "an unknown blank",
    rule: 11,
    stepId: "build",
    input: changeStep(good, "build", { brief: "Do {{nope}}" }),
  },
  {
    what: "too many steps",
    rule: 12,
    stepId: "r14",
    input: add(
      ...Array.from({ length: 15 }, (_, index) =>
        reader(`r${index}`, [index === 0 ? "decide" : `r${index - 1}`]),
      ),
    ),
  },
  {
    what: "publishing without a question",
    rule: 13,
    stepId: "publish",
    input: add(command("publish", "npm publish", ["tests"])),
    canMend: true,
  },
  { what: "no summary", rule: 14, stepId: null, input: { ...good, summary: undefined } },
  {
    what: "a long name",
    rule: 15,
    stepId: "build",
    input: changeStep(good, "build", { name: longName }),
  },
  {
    what: "a step that hands on nothing",
    rule: 16,
    stepId: "build",
    input: without(good, "build", "gives"),
  },
  {
    what: "a row that is too wide",
    rule: 17,
    stepId: "r1",
    input: add(reader("r0"), reader("r1")),
  },
  {
    what: "an unknown field",
    rule: 0,
    stepId: "build",
    input: withStep("build", { secret: 1 }),
  },
];
