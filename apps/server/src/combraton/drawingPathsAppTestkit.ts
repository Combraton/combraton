// The app for the tests of whole pieces of work: all of ours that a run needs, opened and closed again and
// again on one folder of data. Only what stands outside it is made up.
import type { CallError, RunView, WorkUpdate, WorkView } from "@combraton/drawing/views";
import { applyWorkUpdate } from "@combraton/drawing/views";
import { layer as layerMemory } from "@combraton/memory";
import {
  type CommandEnvironment,
  layerDrawingRuns,
  layerRunLog,
  layerRunWork,
  RunFolders,
  RunLog,
  type RunnerError,
  type StepMemory,
  type StepRunner,
} from "@combraton/runner";
import { layerRunEngineInMemory } from "@combraton/runner/testing";
import {
  type AppClock,
  type Chats,
  CombratonServer,
  layer,
  layerWorkflowReading,
  type Programs,
  type Projects,
  type ReadyAgents,
  type RunBranches,
  type WorkflowChats,
  WorkflowProposing,
  WorkflowReading,
} from "@combraton/server";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { layerFromPath } from "./database.ts";
import { layerRunFolders } from "./folders.ts";

type Handlers = Context.Service.Shape<typeof CombratonServer>;

/** What a test can use while the app is open. */
export interface OpenApp {
  readonly server: Handlers;
  readonly folders: Context.Service.Shape<typeof RunFolders>;
  /** What the tools of the agent in the chat about a workflow are made of. */
  readonly reading: Context.Service.Shape<typeof WorkflowReading>;
  readonly proposing: Context.Service.Shape<typeof WorkflowProposing>;
  /** All events of a run, as they are saved. */
  readonly eventsOf: (runId: string) => Effect.Effect<readonly unknown[], RunnerError>;
  /** Waits until the page shows this of a run, and gives the run. */
  readonly until: (
    workId: string,
    path: RunView["path"],
    isThere: (run: RunView) => boolean,
  ) => Effect.Effect<RunView, CallError | Cause.NoSuchElementError | Cause.TimeoutError>;
}

type Outside =
  | AppClock
  | Chats
  | CommandEnvironment
  | Programs
  | Projects
  | ReadyAgents
  | RunBranches
  | StepMemory
  | StepRunner
  | WorkflowChats;

/** All of the app that a run needs, on the data in this folder. Only `outside` is made up. */
export const layerAppOn = (data: string, outside: Layer.Layer<Outside>) =>
  Layer.provideMerge(layer, layerWorkflowReading).pipe(
    Layer.provideMerge(
      layerDrawingRuns.pipe(
        Layer.provide(layerRunEngineInMemory),
        Layer.provideMerge(layerRunWork),
        Layer.provideMerge(layerRunLog),
      ),
    ),
    Layer.provideMerge(layerMemory),
    Layer.provideMerge(layerRunFolders),
    Layer.provideMerge(outside),
    Layer.provideMerge(layerFromPath(`${data}/combraton.sqlite`)),
    Layer.provideMerge(VcsProcess.layer),
    Layer.provideMerge(ServerConfig.layerTest(process.cwd(), data)),
    Layer.provideMerge(NodeServices.layer),
    Layer.fresh,
  );

/** Opens the app, does the work and closes it, as one start and stop. */
export const openerOf =
  (layerApp: ReturnType<typeof layerAppOn>) =>
  <A, E, R>(work: (app: OpenApp) => Effect.Effect<A, E, R>) =>
    Layer.build(layerApp).pipe(
      Effect.flatMap((context) => {
        const server = Context.get(context, CombratonServer);
        return work({
          server,
          folders: Context.get(context, RunFolders),
          reading: Context.get(context, WorkflowReading),
          proposing: Context.get(context, WorkflowProposing),
          eventsOf: Context.get(context, RunLog).read,
          until: watchIn(server),
        });
      }),
      Effect.scoped,
    );

const watchIn =
  (server: Handlers): OpenApp["until"] =>
  (workId, path, isThere) =>
    server.watchWork({ workId }).pipe(
      Stream.mapAccum(
        (): WorkView | null => null,
        (shown, update: WorkUpdate) => {
          const next = applyWorkUpdate(shown, update);
          const there = next?.runs.filter((run) => run.path === path && isThere(run)) ?? [];
          return [next, there] as const;
        },
      ),
      Stream.runHead,
      Effect.flatMap(Effect.fromOption),
      Effect.timeout("20 seconds"),
    );
