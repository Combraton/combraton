import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/** The files of a folder, by their path inside it, with their text. */
export type Files = ReadonlyMap<string, string>;

/** Every file of a folder except git's own. */
export const readFolder = Effect.fn("readFolder")(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const found = yield* fs.readDirectory(folder, { recursive: true });
  // As git writes them, also on Windows.
  const names = found.map((name) => name.replaceAll(path.sep, "/"));
  const files = new Map<string, string>();
  for (const name of names.toSorted()) {
    if (name === ".git" || name.startsWith(".git/")) continue;
    const file = path.join(folder, name);
    if ((yield* fs.stat(file)).type !== "File") continue;
    files.set(name, yield* fs.readFileString(file));
  }
  return files;
});

/**
 * The files of a folder without the ignored ones. It takes each line of `.gitignore` as a plain name
 * of a file or folder at the top, which is enough for a test.
 */
export const readKeptFiles = Effect.fn("readKeptFiles")(function* (folder: string) {
  const files = yield* readFolder(folder);
  const ignored = (files.get(".gitignore") ?? "").split("\n").filter((line) => line !== "");
  const isIgnored = (name: string) =>
    ignored.some((line) => name === line || name.startsWith(`${line}/`));
  return new Map([...files].filter(([name]) => !isIgnored(name)));
});

/** Writes files into a folder, and makes the folder if it is not there. */
export const writeFolder = Effect.fn("writeFolder")(function* (folder: string, files: Files) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(folder, { recursive: true });
  for (const [name, text] of files) {
    const file = path.join(folder, name);
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, text);
  }
});

/** The names of the files that were added, changed or removed between two moments. */
export const changedNames = (before: Files, after: Files) =>
  [...new Set([...before.keys(), ...after.keys()])]
    .filter((name) => before.get(name) !== after.get(name))
    .toSorted();

/** Gives the named files in a folder the text they have in `files`, or removes them. */
export const putFiles = Effect.fn("putFiles")(function* (
  folder: string,
  names: readonly string[],
  files: Files,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* writeFolder(folder, new Map([...files].filter(([name]) => names.includes(name))));
  for (const name of names) {
    if (!files.has(name)) yield* fs.remove(path.join(folder, name), { force: true });
  }
});
