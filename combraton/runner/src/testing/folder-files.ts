import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/** Every file of a folder except git's own, by its path inside the folder, with its text. */
export const readFolder = Effect.fn("readFolder")(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const names = yield* fs.readDirectory(folder, { recursive: true });
  const files = new Map<string, string>();
  for (const name of names.toSorted()) {
    if (name === ".git" || name.startsWith(".git/")) continue;
    const file = path.join(folder, name);
    if ((yield* fs.stat(file)).type !== "File") continue;
    files.set(name, yield* fs.readFileString(file));
  }
  return files;
});

/** Writes files as `readFolder` gives them. */
export const writeFolder = Effect.fn("writeFolder")(function* (
  folder: string,
  files: ReadonlyMap<string, string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(folder, { recursive: true });
  for (const [name, text] of files) {
    const file = path.join(folder, name);
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, text);
  }
});
