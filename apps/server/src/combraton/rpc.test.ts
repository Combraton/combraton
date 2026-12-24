// Our calls through the app's real socket, as the frames that a client sends and gets.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { WebSocket } from "@effect/platform-node/NodeWS";
import {
  type AuthEnvironmentScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  CombratonRpcGroup,
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
  RpcScopeAuthorization,
} from "@combraton-base/contracts";
import { calls } from "@combraton/drawing/views";
import { layer as layerCombratonServer } from "@combraton/server";
import { describe, expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import { HttpRouter, HttpServer } from "effect/http";
import { RpcServer } from "effect/rpc";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- the route needs a real server to open a socket on
import * as NodeHttp from "node:http";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import { requiredScopeForRpcMethod } from "../auth/RpcAuthorization.ts";
import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as RpcInstrumentation from "../observability/RpcInstrumentation.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as AnalyticsService from "../telemetry/AnalyticsService.ts";
import { makeWsRoute, WS_RPC_SERVER_OPTIONS } from "../ws.ts";
import { layerCombratonRpc } from "./rpc.ts";

const decodeFrame = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

// The real sign in, with its sessions in memory.
const layerSignIn = Layer.merge(EnvironmentAuth.layer, AnalyticsService.layer).pipe(
  Layer.provide(ManagedPolicy.layerTest()),
  Layer.provideMerge(SqlitePersistence.layerMemory),
  Layer.provide(ServerSecretStore.layer),
  Layer.provide(ServerEnvironment.layerIdentity),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "combraton-rpc-" })),
  Layer.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const group = CombratonRpcGroup.middleware(RpcScopeAuthorization).middleware(
  RpcInstrumentation.RpcInstrumentation,
);
const route = makeWsRoute((connection) =>
  RpcServer.make(group, WS_RPC_SERVER_OPTIONS).pipe(
    Effect.provide(Layer.merge(connection.middleware, layerCombratonRpc)),
  ),
);

/** Signs in, sends one frame, and gives the answer that ends the call. */
const send = Effect.fnUntraced(function* (
  scopes: ReadonlyArray<AuthEnvironmentScope>,
  frame: string,
) {
  const context = yield* Layer.build(
    HttpRouter.serve(route, { disableListenLog: true }).pipe(
      Layer.provideMerge(
        NodeHttpServer.layer(NodeHttp.createServer, { host: "127.0.0.1", port: 0 }),
      ),
      Layer.provide(layerCombratonServer),
      Layer.provideMerge(layerSignIn),
    ),
  );
  const auth = Context.get(context, EnvironmentAuth.EnvironmentAuth);
  const session = yield* auth.issueSession({ scopes });
  const { address } = Context.get(context, HttpServer.HttpServer);
  const origin = HttpServer.formatAddress(address).replace(/^http/, "ws");
  const url = `${origin}/ws?${ORCHESTRATION_PROTOCOL_QUERY_PARAM}=${ORCHESTRATION_PROTOCOL_VERSION}`;
  const headers = { authorization: `Bearer ${session.token}` };
  const socket = yield* Effect.acquireRelease(
    Effect.sync(() => new WebSocket(url, { headers })),
    (open) => Effect.sync(() => open.terminate()),
  );
  return yield* Effect.callback<unknown>((resume) => {
    socket.on("error", (cause) => resume(Effect.die(cause)));
    socket.on("open", () => socket.send(frame));
    socket.on("message", (data) => {
      const answer = decodeFrame(String(data));
      if (Predicate.hasProperty(answer, "_tag") && answer._tag === "Exit") {
        resume(Effect.succeed(answer));
      }
    });
  });
});

describe("our calls on the app's socket", () => {
  it.live("answer an error with a reason, a sentence and a next action", () =>
    Effect.gen(function* () {
      const answer = yield* send(
        [AuthOrchestrationReadScope],
        '{"_tag":"Request","id":"1","tag":"combraton.getProject","payload":{"projectId":"project-1"},"headers":[]}',
      );
      expect(answer).toEqual({
        _tag: "Exit",
        requestId: "1",
        exit: {
          _tag: "Failure",
          cause: [
            {
              _tag: "Fail",
              error: {
                _tag: "CallError",
                reason: "notBuiltYet",
                message: "This part of Combraton is not built yet.",
                nextAction: "Use a normal chat for now.",
              },
            },
          ],
        },
      });
    }).pipe(Effect.scoped),
  );

  it.live("refuse a session that may only read when it wants to start a run", () =>
    Effect.gen(function* () {
      const answer = yield* send(
        [AuthOrchestrationReadScope],
        '{"_tag":"Request","id":"1","tag":"combraton.startRun","payload":{"workId":"work-1"},"headers":[]}',
      );
      expect(answer).toMatchObject({
        exit: {
          _tag: "Failure",
          cause: [
            {
              error: {
                _tag: "EnvironmentAuthorizationError",
                message:
                  "The authenticated token is missing required scope: orchestration:operate.",
              },
            },
          ],
        },
      });
    }).pipe(Effect.scoped),
  );
});

it("asks for the right that the list gives each call", () => {
  for (const [name, { scope }] of Object.entries(calls)) {
    expect(requiredScopeForRpcMethod(`combraton.${name}`), name).toBe(
      scope === "read" ? AuthOrchestrationReadScope : AuthOrchestrationOperateScope,
    );
  }
});
