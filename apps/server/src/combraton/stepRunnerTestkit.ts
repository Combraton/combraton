// The real step runner on the app's real chats, with a made up agent in place of Codex.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { type StartStep, StepRunner } from "@combraton/runner";
import type { Chats, WorkflowChats } from "@combraton/server";
import {
  CommandId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ThreadId,
} from "@combraton-base/contracts";
import type * as ProviderAdapter from "@combraton-base/provider-core/server/ProviderAdapter";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";

import { makeScheduledTaskServiceLayer } from "../../testkit/ScheduledTaskHarness.ts";
import * as CheckpointStore from "../checkpointing/CheckpointStore.ts";
import * as ServerConfig from "../config.ts";
import * as EffectWorker from "../orchestration-v2/EffectWorker.ts";
import type * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import type * as Recovery from "../orchestration-v2/ProviderRuntimeRecoveryService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ThreadWorkspace from "../project/ThreadWorkspaceService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as VcsDriverRegistry from "../vcs/VcsDriverRegistry.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { type MadeUpAgent, madeUpAdapter, type MadeUpEnd } from "./agentTestkit.ts";
import { layerChats } from "./chats.ts";
import { layerFolders, makeProject, makeRun } from "./folderTestkit.ts";
import { layerStepRunner } from "./stepRunner.ts";
import { layerWorkflowChats } from "./workflowChats.ts";

/** Hands a result back, as the app's tool for agents does. */
export type HandBack = (chatId: ThreadId, value: object) => Effect.Effect<void>;

const writeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** A set-up agent that is ready for steps. */
export const readyProvider = (
  instanceId: string,
  driver: string,
  models: ServerProvider["models"] = [],
): ServerProvider => ({
  instanceId: ProviderInstanceId.make(instanceId),
  driver: ProviderDriverKind.make(driver),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-24T10:00:00.000Z",
  models,
  slashCommands: [],
  skills: [],
});

const layerProviders = (providers: readonly ServerProvider[]) =>
  Layer.effect(
    ProviderRegistry.ProviderRegistry,
    Effect.map(ProviderRegistry.ProviderRegistry, (empty) =>
      ProviderRegistry.ProviderRegistry.of({ ...empty, getProviders: Effect.succeed(providers) }),
    ),
  ).pipe(Layer.provide(ProviderRegistry.layerEmpty));

const layerCheckpoints = CheckpointStore.layer.pipe(
  Layer.provide(VcsDriverRegistry.layer),
  Layer.provide(VcsProcess.layer),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "step runner é " })),
);

/** Makes the project that the steps of the tests name. */
const layerProject = Layer.effectDiscard(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    yield* (yield* ProjectService.ProjectService).create({
      projectId: ProjectId.make("project"),
      commandId: CommandId.make("make-project"),
      title: "A project",
      workspaceRoot: yield* fs.makeTempDirectoryScoped({ prefix: "a project é " }),
    });
  }),
);

/** The step runner of the app with a made up agent in the place of Codex. */
export const layerStepRunnerWith = (
  makeAgent: (handBack: HandBack) => MadeUpAgent,
  canCopy = true,
) =>
  layerStepRunnerOn([readyProvider("codex", "codex")], (handBack) =>
    Effect.succeed([madeUpAdapter(makeAgent(handBack), canCopy)]),
  );

/** The step runner of the app and its chats on these adapters. `makeAdapters` gets a way to hand results back. */
export const layerStepRunnerOn = <R>(
  providers: readonly ServerProvider[],
  makeAdapters: (
    handBack: HandBack,
  ) => Effect.Effect<readonly ProviderAdapter.ProviderAdapter["Service"][], never, R>,
) =>
  Layer.unwrap(
    Effect.gen(function* () {
      // The agent is needed to build the chats, and it hands its results back through them.
      const threads = Deferred.makeUnsafe<ThreadManagement.ThreadManagementService["Service"]>();
      let handed = 0;
      const handBack: HandBack = Effect.fnUntraced(function* (threadId, value) {
        const { submitRunOutput } = yield* Deferred.await(threads);
        handed += 1;
        const commandId = CommandId.make(`hand-back:${handed}`);
        // The app asks every agent for these lists, so an agent hands them in too.
        const json = yield* writeJson({ notChecked: [], made: [], ...value });
        yield* submitRunOutput({ commandId, threadId, json });
      }, Effect.orDie);
      const layerApp = makeScheduledTaskServiceLayer({
        adapters: yield* makeAdapters(handBack),
        settings: {
          providerInstances: Object.fromEntries(
            providers.map(({ instanceId, driver }) => [instanceId, { driver, enabled: true }]),
          ),
        },
      });
      const layerWork = Layer.effectDiscard(
        Effect.gen(function* () {
          yield* Deferred.succeed(threads, yield* ThreadManagement.ThreadManagementService);
          yield* EffectWorker.runDaemon.pipe(Effect.forkScoped);
        }),
      );
      return Layer.mergeAll(layerStepRunner, layerChats, layerWorkflowChats).pipe(
        Layer.provide(ThreadWorkspace.layer),
        Layer.provide(layerWork),
        Layer.provide([
          layerProject,
          layerProviders(providers),
          layerCheckpoints,
          layerFolders,
          ServerSettings.layerTest(),
        ]),
        Layer.provideMerge(layerApp),
        Layer.provide([NodeServices.layer, NodeCrypto.layer]),
      );
    }),
  );

/** The folder of a new run. Only in such a folder are files ever put back. */
export const makeRunFolder = Effect.gen(function* () {
  const { folder, parent } = yield* makeProject();
  // All runs of a test lie together, so each takes its name from the random end of its project.
  return (yield* makeRun(folder, { runId: `run-${parent.slice(-6)}` })).folder;
}).pipe((make) =>
  // Built and not provided, so that the folder stays until the test is over.
  Effect.flatMap(Layer.build(layerFolders), (folders) => Effect.provideContext(make, folders)),
);

/** The words of an agent that does nothing. */
export const said: MadeUpEnd = { said: "That is all." };

/** A step for Codex. */
export const step = (folder: string, change: Partial<StartStep> = {}): StartStep => ({
  key: "run-1/build/1",
  projectId: "project",
  kind: "agent",
  folder,
  title: "Build",
  agent: "codex",
  brief: "Build it",
  files: "changes",
  ...change,
});

/** Runs a test with an agent that is told what to do by the number of its turn. */
export const withTurns = <E>(
  turns: (handBack: HandBack) => readonly MadeUpAgent[],
  test: (
    folder: string,
    texts: readonly string[],
  ) => Effect.Effect<
    void,
    E,
    | StepRunner
    | Chats
    | WorkflowChats
    | ThreadManagement.ThreadManagementService
    | Orchestrator.OrchestratorV2
    | Recovery.ProviderRuntimeRecoveryService
    | Scope.Scope
    | NodeServices.NodeServices
  >,
) => {
  const texts: string[] = [];
  const layer = layerStepRunnerWith((handBack) => {
    const agents = turns(handBack);
    return (turn) => {
      texts.push(turn.text);
      return agents[texts.length - 1]?.(turn) ?? Effect.succeed(said);
    };
  });
  return makeRunFolder.pipe(
    Effect.flatMap((folder) => test(folder, texts)),
    Effect.provide(layer.pipe(Layer.provideMerge(NodeServices.layer))),
  );
};

/** Starts a step and waits for its end. */
export const doStep = Effect.fnUntraced(function* (input: StartStep) {
  const runner = yield* StepRunner;
  const handle = yield* runner.startStep(input);
  return { handle, end: yield* runner.waitForStep(handle) };
});
