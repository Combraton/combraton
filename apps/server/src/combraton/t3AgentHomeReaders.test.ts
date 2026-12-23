import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerSettings,
} from "@combraton-base/contracts";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as AgentMcpServers from "../mcp/AgentMcpServers.ts";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as ProviderSessionRuntime from "../persistence/ProviderSessionRuntime.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as AgentSessionScanner from "../project/AgentSessionScanner.ts";
import { deriveProviderInstanceConfigMap } from "../provider/ProviderInstanceRegistryHydration.ts";
import * as ServerSettingsService from "../serverSettings.ts";
import * as TerminalManager from "../terminal/Manager.ts";
import { makeHome } from "./testHome.ts";

const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const decodeJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

const codex = (config: Record<string, string>) => ({
  driver: ProviderDriverKind.make("codex"),
  config,
});
const claude = (config: Record<string, string>) => ({
  driver: ProviderDriverKind.make("claudeAgent"),
  config,
});

/** One agent with a home in T3 Code's folder for each kind, and one with a home of its own. */
const instances: ServerSettings["providerInstances"] = {
  [ProviderInstanceId.make("codex")]: codex({ homePath: "~/.t3/codex-work" }),
  [ProviderInstanceId.make("claudeAgent")]: claude({ homePath: "~/.t3/claude-work" }),
  [ProviderInstanceId.make("own")]: codex({ homePath: "~/codex-own" }),
};

const writeFile = (file: string, content: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, content);
  });

/** Settings as a server reads them from its file. */
const savedSettings = ServerSettingsService.layer.pipe(
  Layer.provide(ServerSecretStore.layer),
  Layer.provide(ManagedPolicy.layerTest()),
  Layer.provideMerge(Layer.fresh(SqlitePersistence.layerMemory)),
  Layer.provideMerge(
    Layer.fresh(ServerConfig.layerTest(process.cwd(), { prefix: "combraton-settings-" })),
  ),
);

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layerSecureRandom))(
  "an agent home in T3 Code's folder",
  (it) => {
    it.effect("stays in the settings file as written when the agent is renamed", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { home } = yield* makeHome;
        const work = codex({
          homePath: "~/.t3/codex-work",
          shadowHomePath: "~/.t3/codex-work-shadow",
        });
        const saved = yield* Effect.gen(function* () {
          const { settingsPath } = yield* ServerConfig.ServerConfig;
          yield* fs.writeFileString(settingsPath, encodeJson({ providerInstances: { work } }));
          const settings = yield* ServerSettingsService.ServerSettingsService;
          // A client sends back the whole instance it holds, with the change in it.
          const held = (yield* settings.getSettings).providerInstances;
          const workId = ProviderInstanceId.make("work");
          yield* settings.updateSettings({
            providerInstances: {
              ...held,
              [workId]: { ...held[workId]!, displayName: "Work again" },
            },
          });
          return decodeJson(yield* fs.readFileString(settingsPath));
        }).pipe(
          Effect.provide(savedSettings),
          Effect.provideService(HostProcess.HomeDirectory, home),
        );
        assert.deepNestedInclude(saved, {
          "providerInstances.work.displayName": "Work again",
          "providerInstances.work.config": work.config,
        });
      }),
    );

    it.effect("is not scanned for past sessions", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { home } = yield* makeHome;
        const project = () => fs.makeTempDirectoryScoped({ prefix: "workspace-" });
        const [theirCodex, theirClaude, own] = [
          yield* project(),
          yield* project(),
          yield* project(),
        ];
        const rollout = (folder: string, cwd: string) =>
          writeFile(
            path.join(home, folder, "sessions", "2026", "01", "01", "rollout-a.jsonl"),
            `${encodeJson({ type: "session_meta", payload: { id: "a", cwd } })}\n`,
          );
        yield* rollout(".t3/codex-work", theirCodex);
        yield* rollout("codex-own", own);
        yield* writeFile(
          path.join(home, ".t3/claude-work", "projects", "-a", "session.jsonl"),
          `${encodeJson({ type: "user", cwd: theirClaude, sessionId: "b" })}\n${encodeJson({ type: "assistant" })}\n`,
        );
        const stores = Layer.mergeAll(ProjectStore.layer, ProviderSessionRuntime.layer).pipe(
          Layer.provide(SqlitePersistence.layerMemory),
        );
        const { candidates } = yield* Effect.gen(function* () {
          return yield* (yield* AgentSessionScanner.AgentSessionScanner).scan;
        }).pipe(
          Effect.provide(
            AgentSessionScanner.layer.pipe(
              Layer.provide(stores),
              Layer.provide(ServerSettingsService.layerTest({ providerInstances: instances })),
              Layer.provide(ServerConfig.layerTest(home, { prefix: "combraton-scan-" })),
            ),
          ),
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.provideService(HostProcess.Environment, {}),
        );
        assert.deepEqual(
          candidates.map((candidate) => candidate.path),
          [own],
        );
      }),
    );

    it.effect("offers none of its MCP servers", () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const { home } = yield* makeHome;
        const toml = (name: string) => `[mcp_servers.${name}]\ncommand = "echo"\n`;
        yield* writeFile(path.join(home, ".t3/codex-work/config.toml"), toml("theirs"));
        yield* writeFile(path.join(home, "codex-own/config.toml"), toml("own"));
        yield* writeFile(
          path.join(home, ".t3/claude-work/.claude.json"),
          encodeJson({ mcpServers: { "theirs-too": { command: "echo" } } }),
        );
        const { servers } = yield* Effect.gen(function* () {
          return yield* (yield* AgentMcpServers.AgentMcpServers).list;
        }).pipe(
          Effect.provide(
            AgentMcpServers.layer.pipe(
              Layer.provide(ServerSettingsService.layerTest({ providerInstances: instances })),
            ),
          ),
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.provideService(HostProcess.Environment, {}),
        );
        assert.deepEqual(
          servers.map((server) => server.name),
          ["own"],
        );
      }),
    );

    it.effect("gets no sign in terminal", () =>
      Effect.gen(function* () {
        const { home } = yield* makeHome;
        const error = yield* Effect.gen(function* () {
          return yield* TerminalManager.resolveProviderInstanceTerminalEnvironment({
            deriveProviderInstanceConfigMap,
            serverSettings: yield* ServerSettingsService.ServerSettingsService,
            path: yield* Path.Path,
            rawProviderInstanceId: "codex",
            env: undefined,
          });
        }).pipe(
          Effect.provide(ServerSettingsService.layerTest({ providerInstances: instances })),
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.provideService(HostProcess.Environment, {}),
          Effect.flip,
        );
        assert.equal(error._tag, "TerminalProviderEnvironmentError");
      }),
    );
  },
);
