// oxlint-disable effecttsgo/node-builtin-import -- A real server answers the command over HTTP.
import * as NodeHttp from "node:http";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ORCHESTRATION_PROTOCOL_VERSION } from "@combraton-base/contracts";
import * as NetService from "@combraton-base/shared/Net";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as TestConsole from "effect/testing/TestConsole";

import { runCliWith } from "../binCli.ts";
import {
  makePersistedServerRuntimeState,
  persistServerRuntimeState,
} from "../serverRuntimeState.ts";

const descriptor = {
  environmentId: "mcp-url-test",
  label: "mcp-url-test",
  platform: { os: "linux", arch: "x64" },
  serverVersion: "0.0.1",
  orchestrationProtocolVersion: ORCHESTRATION_PROTOCOL_VERSION,
  capabilities: { repositoryIdentity: true },
};

const serving = Effect.acquireRelease(
  Effect.callback<number>((resume) => {
    const server = NodeHttp.createServer((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(descriptor));
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resume(Effect.succeed(typeof address === "object" ? (address?.port ?? 0) : 0));
      server.unref();
    });
  }),
  () => Effect.void,
);

/** Runs `mcp url` beside a server that says it is reached at `host`. */
const mcpUrl = (host: string) =>
  Effect.gen(function* () {
    const port = yield* serving;
    const fs = yield* FileSystem.FileSystem;
    const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "mcp-url-test-" });
    const state = yield* makePersistedServerRuntimeState({
      config: { host: "127.0.0.1", devUrl: undefined },
      port,
    });
    yield* persistServerRuntimeState({
      path: `${baseDir}/userdata/server-runtime.json`,
      state: { ...state, origin: `http://${host}:${port}` },
    });
    const failure = yield* runCliWith(["mcp", "url", "--base-dir", baseDir], {
      version: "0.0.0",
    }).pipe(
      Effect.as(""),
      Effect.catch((error) => Effect.succeed(String(error.message))),
    );
    const printed = (yield* TestConsole.logLines).join("\n");
    const notes = (yield* TestConsole.errorLines).join("\n");
    return { port, printed, said: `${notes}\n${failure}` };
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Layer.mergeAll(
        ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} })),
        Layer.fresh(TestConsole.layer),
        FetchHttpClient.layer,
      ),
    ),
  );

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer, NetService.layer))(
  "mcp url",
  (it) => {
    it.effect("does not tell people to turn on Connect, which is off", () =>
      Effect.gen(function* () {
        const local = yield* mcpUrl("127.0.0.1");
        assert.include(local.printed, `http://127.0.0.1:${local.port}/mcp`);
        assert.include(local.said, "Only agents on this machine can reach this URL.");
        assert.notInclude(local.said, "Connect");

        // Every address of this machine, so not one that sign-in accepts.
        const open = yield* mcpUrl("0.0.0.0");
        assert.include(open.said, "MCP sign-in requires HTTPS or localhost.");
        assert.notInclude(open.said, "Connect");
      }),
    );
  },
);
