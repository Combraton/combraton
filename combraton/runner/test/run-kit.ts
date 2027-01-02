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
  CommandEnvironment,
  DrawingRuns,
  layerDrawingRuns,
  layerNoMemory,
  layerRunWork,
  type NumberedRunEvent,
  type RunEvent,
  RunFolders,
  RunLog,
  type RunInput,
  type StartStep,
  StepRunner,
} from "../src/index.ts";
import {
  commandEnvironment,
  type FakeAgent,
  layerFakeRunFolders,
  layerFakeStepRunner,
  layerRunEngineInMemory,
  layerRunLogInMemory,
} from "../src/testing/index.ts";
import { readFolder, writeFolder } from "../src/testing/folder-files.ts";
import { numbered, runOf } from "./drawings.ts";

/** Writes one file. */
export const put = (folder: string, name: string, text: string) =>
  writeFolder(folder, new Map([[name, text]]));

/** What a test can change in the fake runner. */
export type Runner = Context.Service.Shape<typeof StepRunner>;
type Folders = Context.Service.Shape<typeof RunFolders>;
type Log = Context.Service.Shape<typeof RunLog>;

const layerCommands = Layer.succeed(CommandEnvironment, {
  current: Effect.succeed(commandEnvironment),
});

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
  changeFolders: (folders: Folders) => Folders = (folders) => folders,
  changeLog: (log: Log) => Log = (log) => log,
) {
  const fs = yield* FileSystem.FileSystem;
  const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a run é " });
  yield* put(folder, "birds.txt", "robin\n");
  const saved = new Map<string, readonly NumberedRunEvent[]>();
  const { told, obey } = cast(agents);
  const layer = layerDrawingRuns.pipe(
    Layer.provide(layerRunEngineInMemory),
    Layer.provideMerge(layerRunWork),
    Layer.provide([
      Layer.effect(RunLog, Effect.map(RunLog, changeLog)).pipe(
        Layer.provide(layerRunLogInMemory(saved)),
      ),
      Layer.effect(StepRunner, Effect.map(StepRunner, change)).pipe(
        Layer.provide(layerFakeStepRunner(obey)),
      ),
      Layer.effect(RunFolders, Effect.map(RunFolders, changeFolders)).pipe(
        Layer.provide(layerFakeRunFolders),
      ),
      layerNoMemory,
      layerCommands,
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

/** Single moves without an engine, on events that the test saves. For a restart in a bad moment. */
export const makeMoves = Effect.fnUntraced(function* (
  steps: readonly Step[],
  agents: Record<string, FakeAgent> = {},
  change: (runner: Runner) => Runner = (runner) => runner,
  changeFolders: (folders: Folders, save: (event: RunEvent) => void) => Folders = (folders) =>
    folders,
) {
  const fs = yield* FileSystem.FileSystem;
  const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a run é " });
  yield* put(folder, "birds.txt", "robin\n");
  const input = runOf(steps, [], { folder });
  const saved = new Map<string, readonly NumberedRunEvent[]>();
  const events = () => (saved.get(input.runId) ?? []).map(({ event }) => event);
  const write = (all: readonly RunEvent[]) => void saved.set(input.runId, numbered(all));
  const save = (...more: readonly RunEvent[]) => write([...events(), ...more]);
  const saveAt = (at: string, event: RunEvent) => {
    const before = saved.get(input.runId) ?? [];
    saved.set(input.runId, [...before, { number: before.length + 1, at, event }]);
  };
  const layer = layerRunWork.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.effect(StepRunner, Effect.map(StepRunner, change)).pipe(
          Layer.provide(layerFakeStepRunner(cast(agents).obey)),
        ),
        Layer.effect(
          RunFolders,
          Effect.map(RunFolders, (folders) => changeFolders(folders, save)),
        ).pipe(Layer.provide(layerFakeRunFolders)),
        layerRunLogInMemory(saved),
        layerNoMemory,
        layerCommands,
      ),
    ),
  );
  return {
    input,
    folder,
    layer,
    events,
    files: readFolder(folder),
    save,
    /** Saves one event as if it had happened then, as before the app was closed. */
    saveAt,
    /** Forgets the events after this one, as when the app stopped before they were saved. */
    onlyFirst: (count: number) => write(events().slice(0, count)),
  };
});

/** The kinds of the events, each with its step. Without "stepStarting", which only a restart needs. */
export const types = (events: readonly RunEvent[]) =>
  events
    .filter(({ type }) => type !== "stepStarting")
    .map((event) => ("stepId" in event ? `${event.type} ${event.stepId}` : event.type));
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
