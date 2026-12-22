import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { vi } from "vite-plus/test";

import * as ManagedLimits from "../policy/managedLimits.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { layerNoT3Connect } from "./noT3Connect.ts";

const policyUnderNoT3Connect = (document?: Parameters<typeof ManagedPolicy.layerTest>[0]) =>
  ManagedPolicy.ManagedPolicy.pipe(
    Effect.provide(
      layerNoT3Connect.pipe(
        Layer.provide(ManagedPolicy.layerTest(document)),
        Layer.provide(NodeServices.layer),
      ),
    ),
  );

it.effect("refuses T3 Connect where no managed policy says anything", () =>
  Effect.gen(function* () {
    const policy = yield* policyUnderNoT3Connect();

    assert.isFalse(ManagedLimits.allowsConnect(policy));
    assert.strictEqual(
      (yield* Effect.flip(ManagedLimits.refuseConnect(policy))).message,
      "Combraton's policy does not allow T3 Connect.",
    );
  }),
);

it.effect("keeps what a managed policy already says", () =>
  Effect.gen(function* () {
    const policy = yield* policyUnderNoT3Connect({
      schemaVersion: 1,
      organization: "Example Corp",
      limits: { connect: true, maxRuntimeMode: "approval-required" },
    });

    assert.isFalse(ManagedLimits.allowsConnect(policy));
    assert.strictEqual(policy.document?.organization, "Example Corp");
    assert.strictEqual(policy.document?.limits?.maxRuntimeMode, "approval-required");
  }),
);

it("stays off even where the settings of T3 Connect are set", async () => {
  vi.stubEnv("T3CODE_RELAY_URL", "https://relay.example.test");
  vi.stubEnv("T3CODE_CLERK_PUBLISHABLE_KEY", "pk_test_example");
  vi.stubEnv("T3CODE_CLERK_CLI_OAUTH_CLIENT_ID", "example-client");
  vi.resetModules();

  const { hasCloudPublicConfig } = await import("../cloud/hasCloudPublicConfig.ts");

  assert.isFalse(hasCloudPublicConfig);
  vi.unstubAllEnvs();
});
