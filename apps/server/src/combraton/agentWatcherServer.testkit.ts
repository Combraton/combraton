// A small server that starts one made-up agent and then waits, for a test that kills it hard.
import * as Effect from "effect/Effect";

import {
  layerStarts,
  layerWithoutHelper,
  layerWrapped,
  startAgent,
} from "./agentWatcherTestkit.ts";

const [agent = "", program = "", folder = "", starter, systemdRun] = process.argv.slice(2);

const server = Effect.gen(function* () {
  yield* startAgent(agent === "codex" ? "codex" : "gemini", program, folder);
  return yield* Effect.never;
}).pipe(Effect.scoped, Effect.provide(starter === "plain" ? layerWithoutHelper : layerStarts));
await Effect.runPromise(
  systemdRun === undefined ? server : Effect.provide(server, layerWrapped(systemdRun)),
);
