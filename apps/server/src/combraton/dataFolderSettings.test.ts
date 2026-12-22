import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { refuseT3DataFolder } from "@t3tools/shared/devHome";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { Command } from "effect/cli";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import { resolveServerConfig } from "../cli/config.ts";
import { traceCommand } from "../cli/trace.ts";
import * as ServerConfig from "../config.ts";
import { resolveBaseDir } from "../os-jank.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as ServerSettings from "../serverSettings.ts";
import { OFF } from "../workflows/Workflows.ts";
import { managedWorktreesDirectories, resolveWorktreesDirectory } from "../worktreesDirectory.ts";
import { makeHome, readTree } from "./testHome.ts";

const noFlags = {
  mode: Option.none(),
  port: Option.some(4773),
  host: Option.none(),
  baseDir: Option.none(),
  cwd: Option.none(),
  devUrl: Option.none(),
  noBrowser: Option.none(),
  bootstrapFd: Option.none(),
  autoBootstrapProjectFromCwd: Option.none(),
  logWebSocketEvents: Option.none(),
  tailscaleServeEnabled: Option.none(),
  tailscaleServePort: Option.none(),
  lan: Option.none(),
};

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** Settings as a server reads them from its file. */
const settingsLayer = ServerSettings.layer.pipe(
  Layer.provide(ServerSecretStore.layer),
  Layer.provide(ManagedPolicy.layerTest()),
  Layer.provideMerge(Layer.fresh(SqlitePersistence.layerMemory)),
  Layer.provideMerge(
    Layer.fresh(ServerConfig.layerTest(process.cwd(), { prefix: "combraton-settings-" })),
  ),
);

/** Runs `effect` as a person with this home folder and these settings would. */
const asPerson =
  (home: string, env: Record<string, string>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provide(
        Layer.mergeAll(ConfigProvider.layer(ConfigProvider.fromEnv({ env })), NetService.layer),
      ),
      Effect.provideService(HostProcess.HomeDirectory, home),
    );

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layerSecureRandom))(
  "settings that lead into T3 Code's folder",
  (it) => {
    /** The folder `written` is refused as a data folder. */
    const assertRefused = (home: string, written: string) =>
      resolveBaseDir(written).pipe(
        Effect.provideService(HostProcess.HomeDirectory, home),
        Effect.flip,
        Effect.map((error) => assert.equal(error._tag, "T3DataFolderRefusedError", written)),
      );

    it.effect("refuses a link to something T3 Code has not made yet", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { home, theirs } = yield* makeHome;
        yield* fs.symlink(path.join(theirs, "later"), path.join(home, "link"));
        yield* assertRefused(home, path.join(home, "link"));
      }),
    );

    it.effect("refuses a way that goes through a link and back up", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { home, theirs } = yield* makeHome;
        yield* fs.symlink(path.join(theirs, "userdata"), path.join(home, "link"));
        // Not path.join, which would drop the `..` before the link is followed. A file opened by
        // this path, as written, lands in T3 Code's folder.
        const error = yield* refuseT3DataFolder(`${home}${path.sep}link${path.sep}..`).pipe(
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.flip,
        );
        assert.equal(error._tag, "T3DataFolderRefusedError");
      }),
    );

    it.effect("refuses a hard link to T3 Code's database", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { home, database } = yield* makeHome;
        yield* fs.link(database, path.join(home, "copy.sqlite"));
        yield* assertRefused(home, path.join(home, "copy.sqlite"));
      }),
    );

    it.effect("refuses our data folder when a folder inside it leads into T3 Code's", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { home, theirs } = yield* makeHome;
        const ours = path.join(home, "ours");
        yield* fs.makeDirectory(ours);
        yield* fs.symlink(path.join(theirs, "userdata"), path.join(ours, "userdata"));
        const before = yield* readTree(theirs);
        const error = yield* resolveServerConfig(noFlags, Option.none()).pipe(
          asPerson(home, { COMBRATON_HOME: ours }),
          Effect.flip,
        );
        assert.equal(error._tag, "T3DataFolderRefusedError");
        assert.deepEqual(yield* readTree(theirs), before);
      }),
    );

    it.effect("refuses a trace file there, for writing and for reading", () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const { home, theirs } = yield* makeHome;
        const env = { T3CODE_TRACE_FILE: path.join(theirs, "traces", "server.ndjson") };
        const before = yield* readTree(theirs);

        const serving = yield* resolveServerConfig(noFlags, Option.none()).pipe(
          asPerson(home, env),
          Effect.flip,
        );
        assert.equal(serving._tag, "T3DataFolderRefusedError");

        const reading = yield* Command.runWith(traceCommand, { version: "0" })(["summary"]).pipe(
          asPerson(home, env),
          Effect.flip,
        );
        assert.equal(reading._tag, "T3DataFolderRefusedError");
        assert.deepEqual(yield* readTree(theirs), before);
      }),
    );

    it.effect("takes no worktrees folder there, neither the chosen one nor an earlier one", () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const { home } = yield* makeHome;
        const ours = path.join(home, ".combraton", "worktrees");
        const theirs = path.join(home, ".t3", "worktrees");
        assert.equal(resolveWorktreesDirectory("~/.t3/worktrees", ours, path, home), null);
        assert.deepEqual(
          managedWorktreesDirectories(
            { worktreesDirectory: theirs, previousWorktreesDirectories: [theirs] },
            ours,
            path,
            home,
          ),
          [ours],
        );
      }),
    );

    it.effect("reads a provider's home inside it as not set, so the default home is used", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { home, theirs } = yield* makeHome;
        const codex = { homePath: theirs, shadowHomePath: "~/.t3/shadow", launchArgs: "--keep" };
        const settings = yield* Effect.gen(function* () {
          const { settingsPath } = yield* ServerConfig.ServerConfig;
          yield* fs.writeFileString(
            settingsPath,
            yield* encodeJson({
              providerInstances: {
                second: { driver: "codex", config: codex },
                claudeAgent: { driver: "claudeAgent", config: { homePath: "~/.t3" } },
              },
            }),
          );
          return yield* (yield* ServerSettings.ServerSettingsService).getSettings;
        }).pipe(
          Effect.provide(settingsLayer),
          Effect.provideService(HostProcess.HomeDirectory, home),
        );
        const configs = Object.fromEntries(
          Object.entries(settings.providerInstances).map(([id, instance]) => [id, instance.config]),
        );
        assert.deepInclude(configs.second, {
          homePath: "",
          shadowHomePath: "",
          launchArgs: "--keep",
        });
        assert.deepInclude(configs.claudeAgent, { homePath: "" });
      }),
    );

    it.effect("tells people and agents about our folder when workflows are off", () =>
      Effect.sync(() => {
        assert.include(OFF, "~/.combraton by default");
      }),
    );
  },
);
