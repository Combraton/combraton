import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as NetService from "@combraton-base/shared/Net";
import * as Effect from "effect/Effect";
import type { Command } from "effect/cli";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as TestConsole from "effect/testing/TestConsole";

import { makeCli, runCliWith } from "./binCli.ts";

const CliTestLayer = Layer.mergeAll(
  NodeServices.layer,
  NodeCrypto.layer,
  NetService.layer,
  FetchHttpClient.layer,
);

it.effect("root help stubs describe each subcommand like the subcommand itself", () =>
  Effect.gen(function* () {
    const describe = (cli: Command.Command.Any) =>
      cli.subcommands
        .flatMap((group) => group.commands)
        .map(({ name, description, shortDescription }) => ({
          name,
          description,
          shortDescription,
        }));
    const stubs = describe(yield* makeCli({ args: [], cloudEnabled: true }));
    const loaded = describe(yield* makeCli({ cloudEnabled: true }));
    assert.deepStrictEqual(stubs, loaded);
  }),
);

it.effect("makeCli eagerly loads real subcommands for --wizard=true", () =>
  Effect.gen(function* () {
    const cli = yield* makeCli({ args: ["--wizard=true"] });
    const threadSubcommand = cli.subcommands
      .flatMap((group) => group.commands)
      .find((command) => command.name === "thread");
    assert.isDefined(threadSubcommand);
    const nestedNames = threadSubcommand.subcommands.flatMap((group) =>
      group.commands.map((command) => command.name),
    );
    assert.include(nestedNames, "start");
    assert.include(nestedNames, "send");
  }),
);

it.effect("runCliWith renders full subcommand help for `combraton --help true thread`", () =>
  Effect.gen(function* () {
    yield* runCliWith(["--help", "true", "thread"], { version: "0.0.0" });
    const output = (yield* TestConsole.logLines).map(String).join("\n");

    assert.include(output, "combraton thread");
    assert.include(output, "start");
    assert.include(output, "send");
  }).pipe(Effect.provide(Layer.merge(CliTestLayer, Layer.fresh(TestConsole.layer)))),
);

it.effect("offers no command that needs a release, which Combraton does not publish", () =>
  Effect.gen(function* () {
    const cli = yield* makeCli({ args: [] });
    const names = cli.subcommands.flatMap((group) => group.commands).map(({ name }) => name);
    const needRelease = ["install", "update", "uninstall", "service", "up", "status"];

    assert.deepStrictEqual(
      names.filter((name) => needRelease.includes(name)),
      [],
    );
  }),
);

it.effect("offers no command that reports to the Combraton team", () =>
  Effect.gen(function* () {
    const cli = yield* makeCli({ args: [] });
    const names = cli.subcommands.flatMap((group) => group.commands).map(({ name }) => name);

    assert.deepStrictEqual(
      names.filter((name) => ["feedback", "triage"].includes(name)),
      [],
    );
  }),
);

it.effect("offers no command for Connect devices, which cannot reach Combraton", () =>
  Effect.gen(function* () {
    const cli = yield* makeCli({ args: ["auth"] });
    const auth = cli.subcommands
      .flatMap((group) => group.commands)
      .find(({ name }) => name === "auth");
    const names = auth?.subcommands.flatMap((group) => group.commands).map(({ name }) => name);

    assert.deepStrictEqual(names, ["pairing", "session"]);
  }),
);

it.effect("offers no command that needs a desktop app, which Combraton does not ship", () =>
  Effect.gen(function* () {
    const cli = yield* makeCli({ args: [] });
    const names = cli.subcommands.flatMap((group) => group.commands).map(({ name }) => name);

    assert.notInclude(names, "app");
  }),
);
