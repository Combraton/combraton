// Where the key of MiniMax is after a person entered it: in the secret store and nowhere else.
// oxlint-disable effecttsgo/node-builtin-import -- it searches every file of a real data folder.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { onWindows } from "@combraton/runner/testing";
import { instanceOfAgent, miniMaxInstance } from "@combraton-base/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as ServerSettings from "../serverSettings.ts";

const key = "made-up-minimax-key-41d7";

const layerDataFolder = ServerSettings.layer.pipe(
  Layer.provide(ServerSecretStore.layer),
  Layer.provide(ManagedPolicy.layerTest()),
  Layer.provideMerge(SqlitePersistence.layerConfig),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "minimax key é " })),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

const filesWithKey = (folder: string) =>
  NodeFS.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => NodePath.join(entry.parentPath, entry.name))
    .filter((file) => NodeFS.readFileSync(file).includes(key));

it.live("keeps the key out of the settings, the database and what a page gets", () =>
  Effect.gen(function* () {
    const { baseDir, secretsDir, settingsPath } = yield* ServerConfig.ServerConfig;
    const saved = yield* (yield* ServerSettings.ServerSettingsService).updateProviderInstance({
      operation: "create",
      instanceId: instanceOfAgent.minimax,
      instance: miniMaxInstance(key, NodePath.join(baseDir, "minimax")),
    });
    const page = ServerSettings.redactServerSettingsForClient(saved, { secretReferences: true });

    expect(NodeFS.readFileSync(settingsPath, "utf8")).toContain("MiniMax-M4[1m]");
    const holders = filesWithKey(baseDir);
    expect(holders.map((file) => NodePath.dirname(file))).toEqual([secretsDir]);
    expect(holders.map((file) => NodeFS.statSync(file).mode & 0o777)).toEqual([
      // Windows has no modes. There only the folder of the person keeps others out.
      onWindows ? 0o666 : 0o600,
    ]);
    expect(JSON.stringify(page)).toContain("MiniMax-M4[1m]");
    expect(JSON.stringify(page)).not.toContain(key);
  }).pipe(Effect.provide(layerDataFolder)),
);
