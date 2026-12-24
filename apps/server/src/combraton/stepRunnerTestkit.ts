// The real step runner on the app's real chats, with a made up agent in place of Codex.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  CommandId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ThreadId,
} from "@combraton-base/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { makeScheduledTaskServiceLayer } from "../../testkit/ScheduledTaskHarness.ts";
import * as CheckpointStore from "../checkpointing/CheckpointStore.ts";
import * as ServerConfig from "../config.ts";
import * as EffectWorker from "../orchestration-v2/EffectWorker.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ThreadWorkspace from "../project/ThreadWorkspaceService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as VcsDriverRegistry from "../vcs/VcsDriverRegistry.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { type MadeUpAgent, madeUpAdapter } from "./agentTestkit.ts";
import { layerFolders } from "./folderTestkit.ts";
import { RunProjects } from "./runProjects.ts";
import { layerStepRunner } from "./stepRunner.ts";

/** Hands a result back, as the app's tool for agents does. */
export type HandBack = (chatId: ThreadId, value: unknown) => Effect.Effect<void>;

const writeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const codex: ServerProvider = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: ProviderDriverKind.make("codex"),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-24T10:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
};

const layerProviders = Layer.effect(
  ProviderRegistry.ProviderRegistry,
  Effect.map(ProviderRegistry.ProviderRegistry, (empty) =>
    ProviderRegistry.ProviderRegistry.of({ ...empty, getProviders: Effect.succeed([codex]) }),
  ),
).pipe(Layer.provide(ProviderRegistry.layerEmpty));

const layerCheckpoints = CheckpointStore.layer.pipe(
  Layer.provide(VcsDriverRegistry.layer),
  Layer.provide(VcsProcess.layer),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "step runner é " })),
);

/** One project of the app, to which every folder belongs. */
const layerProject = Layer.effect(
  RunProjects,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const projectId = ProjectId.make("project");
    yield* (yield* ProjectService.ProjectService).create({
      projectId,
      commandId: CommandId.make("make-project"),
      title: "A project",
      workspaceRoot: yield* fs.makeTempDirectoryScoped({ prefix: "a project é " }),
    });
    return RunProjects.of({
      add: () => undefined,
      of: Effect.fn("RunProjects.of")(() => Effect.succeed(projectId)),
    });
  }),
);

/** The step runner of the app. `makeAgent` gets a way to hand results back. */
export const layerStepRunnerWith = (makeAgent: (handBack: HandBack) => MadeUpAgent) =>
  Layer.unwrap(
    Effect.sync(() => {
      // The agent is needed to build the chats, and it hands its results back through them.
      const threads = Deferred.makeUnsafe<ThreadManagement.ThreadManagementService["Service"]>();
      let handed = 0;
      const handBack: HandBack = Effect.fnUntraced(function* (threadId, value) {
        const { submitRunOutput } = yield* Deferred.await(threads);
        handed += 1;
        const commandId = CommandId.make(`hand-back:${handed}`);
        const json = yield* writeJson(value);
        yield* submitRunOutput({ commandId, threadId, json });
      }, Effect.orDie);
      const layerApp = makeScheduledTaskServiceLayer({
        adapters: [madeUpAdapter(makeAgent(handBack))],
      });
      const layerWork = Layer.effectDiscard(
        Effect.gen(function* () {
          yield* Deferred.succeed(threads, yield* ThreadManagement.ThreadManagementService);
          yield* EffectWorker.runDaemon.pipe(Effect.forkScoped);
        }),
      );
      return layerStepRunner.pipe(
        Layer.provide(ThreadWorkspace.layer),
        Layer.provide(layerWork),
        Layer.provide([
          layerProject,
          layerProviders,
          layerCheckpoints,
          layerFolders,
          ServerSettings.layerTest(),
        ]),
        Layer.provide(layerApp),
        Layer.provide([NodeServices.layer, NodeCrypto.layer]),
      );
    }),
  );
