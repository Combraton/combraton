// Changing the drawing of a run, for tests: no call of the page reaches it yet.
import type { Step, Workflow } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import { ProjectMemory } from "@combraton/memory";
import { type NewPlan, StepMemory } from "@combraton/runner";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";

import { changePlan } from "../src/change-plan.ts";
import { layerFollowing } from "../src/following.ts";
import { ChatSteps, layer, WorkflowProposing, WorkflowReading } from "../src/index.ts";
import { layerLive } from "../src/live.ts";
import { layerStore } from "../src/store.ts";
import { workflow } from "./examples.ts";
import type { TestPlace } from "./testkit.ts";

type Change = typeof changePlan;

/** The function that the call of the page will use. */
export class Plans extends Context.Service<
  Plans,
  { readonly change: (...how: Parameters<Change>) => Effect.Effect<void, CallError> }
>()("@combraton/server/test/plans") {}

const layerPlans = Layer.effect(
  Plans,
  Effect.map(Effect.context<Effect.Services<ReturnType<Change>>>(), (services) => ({
    change: flow(changePlan, Effect.provideContext(services)),
  })),
).pipe(
  Layer.provide(layerFollowing),
  Layer.provide(layerLive),
  Layer.provide(layerStore),
  Layer.provide(SecureRandom.layerWebCrypto),
);

/** The whole server, and `Plans` on the same parts: one build makes each layer only once. */
export const layerWithPlans = Layer.merge(layer, layerPlans);

/** What a test may use of the open server, besides its calls. */
export type InServer =
  | ProjectMemory
  | StepMemory
  | ChatSteps
  | Plans
  | WorkflowReading
  | WorkflowProposing;
/** Takes these out of the server that a test has built. */
export const inServer = Context.pick(
  ProjectMemory,
  StepMemory,
  ChatSteps,
  Plans,
  WorkflowReading,
  WorkflowProposing,
);

/** A step that no drawing of these tests has at first. */
export const lint = {
  kind: "check",
  id: "lint",
  name: "Lint",
  command: "npm run lint",
  after: ["tests"],
} as const;

/** The small drawing with this step in the place of its last one, the question. */
export const drawingWith = (step: Step): Workflow => ({
  ...workflow,
  steps: [...workflow.steps.slice(0, 3), step],
});
/** The small drawing with a command at its end that nobody has run. */
export const withLint = drawingWith(lint);

/** The small drawing with one more command after its last step. */
export const more: Workflow = {
  ...workflow,
  steps: [...workflow.steps, { ...lint, after: ["decide"] }],
};

const how = { workflow: withLint, words: "", proposedBy: "person", basedOn: 0 } as const;
/** The person changes the drawing of a run, by hand and without a word. */
export const change = (runId: string, other: Partial<Parameters<Change>[0]> = {}) =>
  Effect.flatMap(Plans, (plans) => plans.change({ ...how, runId, ...other }));

/** Lets the made up runner save each change, as the real one does. */
export const takeChanges = ({ runs, runner }: TestPlace, type: "planChanged" | "wentOn") =>
  Object.assign(runs, {
    changePlan: ({ input, workflow, words, proposedBy }: NewPlan) =>
      runner.push(input.runId, { type, workflow, words, proposedBy }),
  });
