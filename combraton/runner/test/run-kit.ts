// Whole runs with made up agents, on the engine that keeps nothing. The app's engine has its own test.
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { Loop, Step } from "@combraton/drawing";
import { it } from "@effect/vitest";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import {
  DrawingRuns,
  layerDrawingRuns,
  layerNoMemory,
  layerRunWork,
  type NumberedRunEvent,
  type RunEvent,
  type RunInput,
  type StartStep,
  StepRunner,
} from "../src/index.ts";
import {
  type FakeAgent,
  layerFakeRunFolders,
  layerFakeStepRunner,
  layerRunEngineInMemory,
  layerRunLogInMemory,
} from "../src/testing/index.ts";
import { readFolder, writeFolder } from "../src/testing/folder-files.ts";
import { runOf } from "./drawings.ts";

/** Writes one file. */
export const put = (folder: string, name: string, text: string) =>
  writeFolder(folder, new Map([[name, text]]));

type Runner = Context.Service.Shape<typeof StepRunner>;

/** What the agents were told, and a made up agent for each step by its name. */
const cast = (agents: Record<string, FakeAgent>) => {
  const told: StartStep[] = [];
  const obey: FakeAgent = (step, chat) => {
    told.push(step);
    return (agents[step.title] ?? (() => Effect.succeed({ result: `Did ${step.title}` })))(
      step,
      chat,
    );
  };
  return { told, obey };
};

/** A run in a real folder with one file, and everything to run and watch it. */
export const makeRun = Effect.fnUntraced(function* (
  steps: readonly Step[],
  agents: Record<string, FakeAgent> = {},
  loops: readonly Loop[] = [],
  change: (runner: Runner) => Runner = (runner) => runner,
) {
  const fs = yield* FileSystem.FileSystem;
  const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a run é " });
  yield* put(folder, "birds.txt", "robin\n");
  const saved = new Map<string, readonly NumberedRunEvent[]>();
  const { told, obey } = cast(agents);
  const layer = layerDrawingRuns.pipe(
    Layer.provide(layerRunEngineInMemory),
    Layer.provide(layerRunWork),
    Layer.provide([
      layerRunLogInMemory(saved),
      Layer.effect(StepRunner, Effect.map(StepRunner, change)).pipe(
        Layer.provide(layerFakeStepRunner(obey)),
      ),
      layerFakeRunFolders,
      layerNoMemory,
    ]),
  );
  const input: RunInput = runOf(steps, loops, { folder });
  const events = () => (saved.get(input.runId) ?? []).map(({ event }) => event);
  const until = Effect.fnUntraced(function* (type: RunEvent["type"], count = 1) {
    const runs = yield* DrawingRuns;
    let seen = 0;
    yield* runs.events(input.runId).pipe(
      Stream.takeUntil(({ event }) => event.type === type && ++seen === count),
      Stream.runDrain,
    );
    return events().filter((event) => event.type === type)[count - 1]!;
  });
  return { input, folder, layer, told, events, until, files: readFolder(folder) };
});

/** The kinds of the events, each with its step. */
export const types = (events: readonly RunEvent[]) =>
  events.map((event) => ("stepId" in event ? `${event.type} ${event.stepId}` : event.type));
/** A test in real time, because folders and commands are real. */
export const live = (name: string, test: () => Effect.Effect<void, unknown, never>) =>
  it.live(name, test);
/** Gives a test real files and commands. */
export const provided = <A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices | import("effect/Scope").Scope>,
) => effect.pipe(Effect.scoped, Effect.provide(NodeServices.layer), Effect.asVoid);

/** An agent that writes one file. */
export const writes =
  (name: string): FakeAgent =>
  ({ folder }) =>
    put(folder, name, "new\n").pipe(Effect.as({ result: `Wrote ${name}` }));
