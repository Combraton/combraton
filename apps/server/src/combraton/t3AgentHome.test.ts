import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  ClaudeSettings,
  CodexSettings,
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderInstanceEnvironment,
} from "@t3tools/contracts";
import type { AnyProviderDriver, ProviderInstance } from "@t3tools/provider-core/server/driver";
import * as SecretResolver from "@t3tools/secret-provider-core/server/SecretResolver";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { t3DataFolderRefusal } from "@t3tools/shared/t3DataFolder";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { makeProviderInstanceRegistry } from "../provider/ProviderInstanceRegistry.ts";
import { makeHome } from "./testHome.ts";

const instanceId = ProviderInstanceId.make("work");
const noSecrets = Layer.succeed(SecretResolver.SecretResolver, {
  label: (provider) => Effect.succeed(provider),
  read: () => Effect.succeed([]),
  invalidate: () => Effect.void,
});

interface Instance {
  readonly driver?: "codex" | "claudeAgent";
  readonly config?: Record<string, string>;
  readonly own?: Record<string, string>;
  readonly server?: Record<string, string>;
}

/** Builds one instance as the server would, and tells whether its driver ran or why not. */
const build = (instance: Instance) =>
  Effect.gen(function* () {
    const { home } = yield* makeHome;
    const driverKind = ProviderDriverKind.make(instance.driver ?? "codex");
    let created = false;
    const driver: AnyProviderDriver = {
      driverKind,
      metadata: { displayName: "Fake" },
      configSchema: instance.driver === "claudeAgent" ? ClaudeSettings : CodexSettings,
      defaultConfig: () => ({}),
      create: (input) =>
        Effect.sync(() => {
          created = true;
          // Only the id and the switch are read by the registry.
          return { instanceId: input.instanceId, enabled: input.enabled } as ProviderInstance;
        }),
    };
    const environment: ProviderInstanceEnvironment = Object.entries(instance.own ?? {}).map(
      ([name, value]) => ({ name, value, sensitive: false }),
    );
    const { registry } = yield* makeProviderInstanceRegistry({
      drivers: [driver],
      configMap: {
        [instanceId]: { driver: driverKind, config: instance.config ?? {}, environment },
      },
    }).pipe(
      Effect.provide(noSecrets),
      Effect.provideService(HostProcess.HomeDirectory, home),
      Effect.provideService(HostProcess.Environment, instance.server ?? {}),
    );
    const [unavailable] = yield* registry.listUnavailable;
    return { created, reason: unavailable?.unavailableReason };
  });

it.layer(NodeServices.layer)("an agent whose home is in T3 Code's folder", (it) => {
  const theirs = "~/.t3/codex-work";
  it.effect.each<[string, Instance]>([
    ["in its home setting", { config: { homePath: theirs } }],
    ["in its shadow home setting", { config: { shadowHomePath: theirs } }],
    ["behind a space", { config: { homePath: `  ${theirs}` } }],
    ["in its own variable", { own: { CODEX_HOME: theirs } }],
    ["in the server's variable", { server: { CODEX_HOME: theirs } }],
    [
      "in the server's variable for Claude",
      { driver: "claudeAgent", server: { CLAUDE_CONFIG_DIR: theirs } },
    ],
  ])("is not started when the home is %s, and says why", ([, instance]) =>
    Effect.gen(function* () {
      assert.deepEqual(yield* build(instance), {
        created: false,
        reason: t3DataFolderRefusal(theirs),
      });
    }),
  );

  it.effect.each<[string, Instance]>([
    ["has a home of its own", { config: { homePath: "~/codex-work" } }],
    [
      "has its own home setting beside a server variable that points there",
      { config: { homePath: "~/codex-work" }, server: { CODEX_HOME: theirs } },
    ],
    [
      "has its own variable beside a server variable that points there",
      { own: { CODEX_HOME: "~/codex-work" }, server: { CODEX_HOME: theirs } },
    ],
  ])("is started as usual when it %s", ([, instance]) =>
    Effect.gen(function* () {
      assert.deepEqual(yield* build(instance), { created: true, reason: undefined });
    }),
  );
});
