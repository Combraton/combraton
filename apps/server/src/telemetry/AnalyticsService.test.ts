import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as AnalyticsService from "./AnalyticsService.ts";

// Everything a person, a script or an old install could set to ask for usage reports.
const EVERYTHING_ON = {
  COMBRATON_TELEMETRY_ENABLED: "true",
  COMBRATON_TELEMETRY_KEY: "a-key",
  COMBRATON_TELEMETRY_HOST: "https://telemetry.example.test",
  COMBRATON_TELEMETRY_FLUSH_BATCH_SIZE: "1",
  DO_NOT_TRACK: "0",
  CI: "0",
};

it.effect("the server's analytics layer sends nothing with everything switched on", () =>
  Effect.gen(function* () {
    const requests: string[] = [];
    const network = HttpClient.make((request) => {
      requests.push(request.url);
      return Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null)));
    });

    const recorded = yield* Effect.gen(function* () {
      const analytics = yield* AnalyticsService.AnalyticsService;
      const queued = yield* analytics.record("server.boot.heartbeat", { threadCount: 1 });
      yield* analytics.recordOwners([{ source: "device", ownerId: "a-device" }], "client");
      yield* analytics.flush;
      return queued;
    }).pipe(
      Effect.provide(
        AnalyticsService.layer.pipe(
          Layer.provide(ServerConfig.layerTest("/repo", { prefix: "combraton-analytics-" })),
          Layer.provide(ManagedPolicy.layerTest()),
          Layer.provide(Layer.succeed(HttpClient.HttpClient, network)),
          Layer.provide(Layer.succeed(HostProcess.Environment, EVERYTHING_ON)),
          Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: EVERYTHING_ON }))),
          Layer.provide(NodeServices.layer),
          Layer.provide(NodeCrypto.layer),
        ),
      ),
    );

    assert.isFalse(recorded);
    assert.deepStrictEqual(requests, []);
  }),
);
