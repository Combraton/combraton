import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  ClaudeSettings,
  CodexSettings,
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderInstanceEnvironment,
} from "@combraton-base/contracts";
import type {
  AnyProviderDriver,
  ProviderInstance,
} from "@combraton-base/provider-core/server/driver";
import * as SecretResolver from "@combraton-base/secret-provider-core/server/SecretResolver";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { t3DataFolderRefusal } from "@combraton-base/shared/t3DataFolder";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { makeProviderInstanceRegistry } from "../provider/ProviderInstanceRegistry.ts";
import { withoutT3AgentHomes } from "./t3AgentHome.ts";
import { makeHome } from "./testHome.ts";

const instanceId = ProviderInstanceId.make("work");
const noSecrets = Layer.succeed(SecretResolver.SecretResolver, {
  label: (provider) => Effect.succeed(provider),
  read: () => Effect.succeed([]),
  invalidate: () => Effect.void,
});

interface Instance {
  readonly driver?: "codex" | "claudeAgent" | "muse";
  readonly config?: Record<string, string>;
  readonly own?: Record<string, string>;
  readonly server?: Record<string, string>;
  readonly platform?: NodeJS.Platform;
  readonly given?: Array<Given>;
}

/** What a driver got: the instance's own variables and the server's. */
interface Given {
  readonly own: Record<string, string>;
  readonly server: NodeJS.ProcessEnv;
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
        Effect.gen(function* () {
          created = true;
          instance.given?.push({
            own: Object.fromEntries(input.environment.map(({ name, value }) => [name, value])),
            server: yield* HostProcess.Environment,
          });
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
      Effect.provideService(HostProcess.Platform, instance.platform ?? "linux"),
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
  ])("is not started when the home is %s, and says why", ([, instance]) =>
    Effect.gen(function* () {
      assert.deepEqual(yield* build(instance), {
        created: false,
        reason: t3DataFolderRefusal(theirs),
      });
    }),
  );

  it.effect.each<[string, string, Instance]>([
    ["its own", "CODEX_HOME", { own: { CODEX_HOME: theirs } }],
    ["the server's", "CODEX_HOME", { server: { CODEX_HOME: theirs } }],
    [
      "the server's, for Claude,",
      "CLAUDE_CONFIG_DIR",
      { driver: "claudeAgent", server: { CLAUDE_CONFIG_DIR: theirs } },
    ],
    [
      "its own, in other capitals on Windows,",
      "CODEX_HOME",
      { own: { codex_home: theirs }, platform: "win32" },
    ],
    [
      "the server's, in other capitals on Windows,",
      "CODEX_HOME",
      { server: { Codex_Home: theirs }, platform: "win32" },
    ],
  ])("is not started when %s %s points there, and names it", ([, variable, instance]) =>
    Effect.gen(function* () {
      assert.deepEqual(yield* build(instance), {
        created: false,
        reason: `${variable} points to ${theirs}, which is inside the .t3 folder of another app, so Combraton leaves it alone. Choose another place.`,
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
    ["has a variable in other capitals where capitals count", { own: { codex_home: theirs } }],
  ])("is started as usual when it %s", ([, instance]) =>
    Effect.gen(function* () {
      assert.deepEqual(yield* build(instance), { created: true, reason: undefined });
    }),
  );

  it.effect("takes only agent home variables that lead there out of a command's environment", () =>
    Effect.gen(function* () {
      const environment = { codex_home: theirs, CLAUDE_CONFIG_DIR: "~/claude", PATH: theirs };
      const kept = yield* withoutT3AgentHomes(environment).pipe(
        Effect.provideService(HostProcess.Platform, "win32"),
      );
      assert.deepStrictEqual(kept, { ...environment, codex_home: undefined });
    }),
  );

  // The Claude and Muse libraries start their programs themselves, past the spawner.
  it.effect("gives a driver no agent home that leads into T3 Code's folder", () =>
    Effect.gen(function* () {
      const given: Array<Given> = [];
      yield* build({
        driver: "muse",
        own: { CODEX_HOME: theirs, OWN: "own" },
        server: { CLAUDE_CONFIG_DIR: theirs, SHARED: "shared" },
        given,
      });
      assert.deepStrictEqual(given, [
        { own: { OWN: "own" }, server: { CLAUDE_CONFIG_DIR: undefined, SHARED: "shared" } },
      ]);
    }),
  );
});
