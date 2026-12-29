// A run in a folder of a larger repository: its files beside that folder are its own too, and no more.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { placeInside } from "../src/inside-folder.ts";

it.live("a file beside the folder counts to the home of the run, and one above does not", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const { join } = yield* Path.Path;
    const top = yield* fs.makeTempDirectoryScoped({ prefix: "runs ü " });
    const home = join(top, "run-1");
    const from = join(home, "copy", "packages", "shop");
    yield* fs.makeDirectory(from, { recursive: true });
    yield* fs.writeFileString(join(home, "copy", "read me.md"), "Hello");
    yield* fs.writeFileString(join(top, "run-2.md"), "of another run");
    const find = (root: string, name: string) =>
      placeInside(root, { from, name }).pipe(
        Effect.catch(({ message }) => Effect.succeed(message)),
      );
    const outside = "This is not a file in this folder.";
    expect(yield* find(home, "../../read me.md")).toBe(join(home, "copy", "read me.md"));
    expect(yield* find(from, "../../read me.md")).toBe(outside);
    expect(yield* find(home, "../../../../run-2.md")).toBe(outside);
    // A folder that a link leads to is the same folder, and the answer keeps the name it was asked by.
    const other = join(top, "by another name");
    yield* fs.symlink(home, other);
    expect(yield* find(other, "../../read me.md")).toBe(join(other, "copy", "read me.md"));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
