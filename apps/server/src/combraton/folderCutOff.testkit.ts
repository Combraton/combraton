// Merges a run in a process of its own, which ends itself in the middle, as in a power cut, or right
// after all files are in place.
// oxlint-disable effecttsgo/node-builtin-import -- it reads the note of the merge itself
import * as NodeFS from "node:fs";

import * as Effect from "effect/Effect";

import { instead, layerFoldersIn, mergeSeen } from "./folderTestkit.ts";

const [data = "", folder = "", projectFolder = "", renames = ""] = process.argv.slice(2);
let left = Number(renames);
const isDone = (note: string) => NodeFS.readFileSync(note, "utf8").includes('"isDone":true');

const merge = Effect.gen(function* () {
  yield* instead("rename", (real) => async (from, to) => {
    await real(from, to);
    // The note is renamed too, but only moves inside the project count.
    if (`${to}`.startsWith(projectFolder)) left -= 1;
    const isAll = `${to}`.endsWith("merge.json") && isDone(`${to}`);
    if (left === 0 || (renames === "all" && isAll)) process.kill(process.pid, "SIGKILL");
  });
  yield* mergeSeen({ folder, projectFolder });
});

await Effect.runPromise(
  merge.pipe(Effect.scoped, Effect.provide(layerFoldersIn(data)), Effect.orDie),
);
