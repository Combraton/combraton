// Merges a run in a process of its own, which ends itself in the middle, as in a power cut.
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { instead, layerFoldersIn } from "./folderTestkit.ts";

const [data = "", folder = "", projectFolder = "", renames = ""] = process.argv.slice(2);
let left = Number(renames);

const merge = Effect.gen(function* () {
  const folders = yield* RunFolders;
  yield* instead("rename", (real) => async (from, to) => {
    await real(from, to);
    // The note is renamed too, but only moves inside the project count.
    if (`${to}`.startsWith(projectFolder)) left -= 1;
    if (left === 0) process.kill(process.pid, "SIGKILL");
  });
  yield* folders.mergeInto({ folder, projectFolder });
});

await Effect.runPromise(
  merge.pipe(Effect.scoped, Effect.provide(layerFoldersIn(data)), Effect.orDie),
);
