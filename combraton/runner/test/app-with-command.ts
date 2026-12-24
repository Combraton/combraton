// A small app that runs one command, for a test that kills it hard.
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";

import { runCommand } from "../src/run-check.ts";

const app = Effect.gen(function* () {
  const [command = "", folder = ""] = (yield* HostProcess.Arguments).slice(2);
  yield* runCommand(command, folder, { PATH: "/usr/bin:/bin" });
});
await Effect.runPromise(app.pipe(Effect.provide(NodeServices.layer)));
