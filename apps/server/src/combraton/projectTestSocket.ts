// The app's real socket with our calls on it, for tests: as the frames that a client sends and gets.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { WebSocket } from "@effect/platform-node/NodeWS";
import {
  type AuthEnvironmentScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  CombratonRpcGroup,
  EnvironmentHttpApi,
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
  RpcScopeAuthorization,
} from "@combraton-base/contracts";
import { layer as layerMemory } from "@combraton/memory";
import { layerFakeDrawingRuns, layerFakeRunFolders } from "@combraton/runner/testing";
import { applyWorkUpdate, WorkUpdate, type WorkView } from "@combraton/drawing/views";
import { layer as layerCombratonServer } from "@combraton/server";
import { Telegram } from "@combraton/telegram";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Etag, HttpPlatform, HttpRouter, HttpServer } from "effect/http";
import { HttpApi, HttpApiBuilder } from "effect/http-api";
import { RpcServer } from "effect/rpc";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- the route needs a real server to open a socket on
import * as NodeHttp from "node:http";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as AuthHttp from "../auth/http.ts";
import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as RpcInstrumentation from "../observability/RpcInstrumentation.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as CombratonProjectFileLoader from "../project/CombratonProjectFileLoader.ts";
import * as ProjectEnrichmentService from "../project/ProjectEnrichmentService.ts";
import * as ProjectFaviconResolver from "../project/ProjectFaviconResolver.ts";
import * as RepositoryIdentityResolver from "../project/RepositoryIdentityResolver.ts";
import * as RuntimeLayer from "../orchestration-v2/runtimeLayer.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import * as AnalyticsService from "../telemetry/AnalyticsService.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { makeWsRoute, WS_RPC_SERVER_OPTIONS } from "../ws.ts";
import { layerFromPath } from "./database.ts";
import { layerNoAgents } from "./noAgentsTestkit.ts";
import { layerProjectFolders } from "./projectFolders.ts";
import { layerCombratonRpc } from "./rpc.ts";

const Frame = Schema.Struct({
  _tag: Schema.String,
  requestId: Schema.optionalKey(Schema.String),
  values: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  exit: Schema.optionalKey(Schema.Unknown),
});
const decodeUpdate = Schema.decodeUnknownSync(WorkUpdate);
const encodeFrame = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const decodeFrame = Schema.decodeUnknownSync(Schema.fromJsonString(Frame));

// The real sign in, with its sessions in memory.
const layerSignIn = Layer.merge(EnvironmentAuth.layer, AnalyticsService.layer).pipe(
  Layer.provide(ManagedPolicy.layerTest()),
  Layer.provideMerge(SqlitePersistence.layerMemory),
  Layer.provideMerge(ServerSecretStore.layer),
  Layer.provide(ServerEnvironment.layerIdentity),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "combraton-rpc-" })),
  Layer.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

// The projects of the app, in its own database, as the app keeps them.
const layerProjects = RuntimeLayer.layerProjectService.pipe(
  Layer.provide(ProjectEnrichmentService.layer),
  Layer.provide(RepositoryIdentityResolver.layer),
  Layer.provide(ProjectFaviconResolver.layer),
  Layer.provide(CombratonProjectFileLoader.layer),
  Layer.provide(WorkspacePaths.layer),
  Layer.provide(ServerSettings.layerTest()),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "combraton-rpc-" })),
  Layer.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);
const layerOurs = layerCombratonServer.pipe(
  // No test here calls Telegram.
  Layer.merge(Layer.mock(Telegram)({ watchTelegram: () => Stream.never })),
  Layer.provide(layerNoAgents),
  Layer.provideMerge(layerFakeRunFolders),
  Layer.provideMerge(layerFakeDrawingRuns),
  Layer.provide(layerMemory),
  Layer.provide(layerFromPath(":memory:")),
  Layer.provide(layerProjectFolders),
  Layer.provide(VcsProcess.layer),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "combraton-rpc-" })),
  Layer.provide(NodeServices.layer),
);

const group = CombratonRpcGroup.middleware(RpcScopeAuthorization).middleware(
  RpcInstrumentation.RpcInstrumentation,
);
const route = makeWsRoute((connection) =>
  RpcServer.make(group, WS_RPC_SERVER_OPTIONS).pipe(
    Effect.provide(Layer.merge(connection.middleware, layerCombratonRpc)),
  ),
);

// The calls over HTTP with which a device is paired.
class SignInApi extends HttpApi.make("environment").add(EnvironmentHttpApi.groups.auth) {}
const signInRoutes = HttpApiBuilder.layer(SignInApi).pipe(
  Layer.provide(AuthHttp.layer),
  Layer.provide(AuthHttp.layerAuthenticatedAuth),
  Layer.provide(HttpPlatform.layer),
  Layer.provide(Etag.layerWeak),
  Layer.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

type Server = Effect.Success<typeof startServer>;
/** Who opens a socket: a person who paired, a program with a key of `auth session issue`, or this token. */
type By = "person" | "key" | { readonly token: string };

const startServer = Layer.build(
  HttpRouter.serve(Layer.merge(route, signInRoutes), { disableListenLog: true }).pipe(
    Layer.provideMerge(NodeHttpServer.layer(NodeHttp.createServer, { host: "127.0.0.1", port: 0 })),
    Layer.provideMerge(layerOurs),
    Layer.provideMerge(layerProjects),
    Layer.provideMerge(layerSignIn),
    Layer.provide(NodeCrypto.layer),
  ),
);

/** Signs in as the app does it for each of the two, and gives what proves it. */
const signIn = Effect.fnUntraced(function* (
  server: Server,
  scopes: ReadonlyArray<AuthEnvironmentScope>,
  by: By,
) {
  if (typeof by === "object") return by.token;
  const auth = Context.get(server, EnvironmentAuth.EnvironmentAuth);
  if (by === "key") return (yield* auth.issueSession({ scopes })).token;
  const { credential } = yield* auth.createPairingLink({ scopes });
  const device = { deviceType: "desktop" } as const;
  const paired = yield* auth.exchangeBootstrapCredentialForAccessToken(
    credential,
    undefined,
    device,
  );
  return paired.access_token;
});

/** Opens a socket with these rights. `send` and `next` are its two ends. Without a server it starts one. */
export const connect = Effect.fnUntraced(function* (
  scopes: ReadonlyArray<AuthEnvironmentScope>,
  by: By = "person",
  running?: Server,
) {
  const context = running ?? (yield* startServer);
  const token = yield* signIn(context, scopes, by);
  const { address } = Context.get(context, HttpServer.HttpServer);
  const origin = HttpServer.formatAddress(address).replace(/^http/, "ws");
  const url = `${origin}/ws?${ORCHESTRATION_PROTOCOL_QUERY_PARAM}=${ORCHESTRATION_PROTOCOL_VERSION}`;
  const headers = { authorization: `Bearer ${token}` };
  const socket = yield* Effect.acquireRelease(
    Effect.sync(() => new WebSocket(url, { headers })),
    (open) => Effect.sync(() => open.terminate()),
  );
  const frames = yield* Queue.unbounded<typeof Frame.Type>();
  socket.on("message", (data) => Queue.offerUnsafe(frames, decodeFrame(String(data))));
  yield* Effect.callback<void>((resume) => {
    socket.on("error", (cause) => resume(Effect.die(cause)));
    socket.on("open", () => resume(Effect.void));
  });
  return {
    context,
    send: (frame: string) => Effect.sync(() => socket.send(frame)),
    next: Queue.take(frames),
  };
});

/** A page that watches one work and makes other calls on the same socket. */
export const openPage = Effect.fnUntraced(function* (by: By = "person", running?: Server) {
  const scopes = [AuthOrchestrationReadScope, AuthOrchestrationOperateScope];
  const wire = yield* connect(scopes, by, running);
  let lastId = 0;
  let work: WorkView | null = null;

  const request = Effect.fnUntraced(function* (name: string, payload: unknown) {
    lastId += 1;
    const id = String(lastId);
    const tag = `combraton.${name}`;
    yield* wire.send(yield* encodeFrame({ _tag: "Request", id, tag, payload, headers: [] }));
    return id;
  });
  /** Takes the next frame. An update changes the work and is confirmed, as a page does. */
  const read = Effect.gen(function* () {
    const frame = yield* wire.next;
    if (frame._tag !== "Chunk") return frame;
    work = (frame.values ?? []).map((value) => decodeUpdate(value)).reduce(applyWorkUpdate, work);
    yield* wire.send(yield* encodeFrame({ _tag: "Ack", requestId: frame.requestId }));
    return frame;
  });
  return {
    context: wire.context,
    watch: (workId: string) => request("watchWork", { workId }),
    call: Effect.fnUntraced(function* (name: string, payload: unknown) {
      const id = yield* request(name, payload);
      let frame = yield* read;
      while (frame._tag !== "Exit" || frame.requestId !== id) frame = yield* read;
      return frame.exit;
    }),
    until: Effect.fnUntraced(function* (isThere: (shown: WorkView) => boolean) {
      while (work === null || !isThere(work)) yield* read;
      return work;
    }),
  };
});
