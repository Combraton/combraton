import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as NetService from "@combraton-base/shared/Net";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import { runCliWith } from "../binCli.ts";
import { resolveHostCliHint, resolveRootCliCommand } from "../cli/invocation.ts";

// We publish no npm package, so a `combraton` on PATH may be a stranger's program. What the app
// tells a person or an agent to run names our own file, as the README starts it.
const entry = "/srv/my clone/apps/server/dist/bin.mjs";
const own = "node '/srv/my clone/apps/server/dist/bin.mjs'";

const layer = Layer.mergeAll(
  NodeServices.layer,
  NodeCrypto.layer,
  NetService.layer,
  FetchHttpClient.layer,
);

it.layer(layer)("the command the app names", (it) => {
  /** Runs `effect` as the built server on Linux, with a stranger's `combraton` first on PATH. */
  const asShipped = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const bin = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(path.join(bin, "combraton"), "#!/bin/sh\n", { mode: 0o755 });
      const node = "/home/theo/.nvm/versions/node/v26/bin/node";
      return yield* effect.pipe(
        Effect.provideService(HostProcess.ExecutablePath, node),
        Effect.provideService(HostProcess.Arguments, [node, entry]),
        Effect.provideService(HostProcess.IsExecutable, false),
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(HostProcess.Environment, { PATH: bin }),
      );
    });

  it.effect("is our own file, not a combraton found on PATH", () =>
    Effect.gen(function* () {
      const hint = yield* asShipped(resolveHostCliHint("serve", Option.none()));
      assert.equal(hint, `${own} serve`);
      const root = yield* asShipped(resolveRootCliCommand("browser setup"));
      assert.equal(root, `sudo env "PATH=$PATH" ${own} browser setup`);
    }),
  );

  it.effect("is our own file in the answer to an unknown word", () =>
    Effect.gen(function* () {
      const error = yield* asShipped(runCliWith(["no-such-word"], { version: "0.0.0" })).pipe(
        Effect.flip,
      );
      assert.include(String(error.message), `Use "${own} --help" for commands`);
      assert.include(String(error.message), `such as "${own} ./my-project"`);
    }),
  );
});
