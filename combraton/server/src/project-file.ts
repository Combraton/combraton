// The one way to read a file of a project. Anybody can have written what is in a cloned project, so
// a file can be a link to anywhere, a device without an end, or larger than the memory.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

/** The most bytes that are read of one file. Our own names and settings never need more. */
const LARGEST_FILE = 200_000;

/** The text of a file, or why it is not read. */
export type ProjectFile =
  | { readonly text: string }
  | { readonly why: "outside" | "notAFile" | "tooLarge" };

/** Whether a real path lies in a real folder. */
export const isInside = (path: Path.Path, inner: string, outer: string) =>
  inner.startsWith(outer.endsWith(path.sep) ? outer : `${outer}${path.sep}`);

/**
 * Reads an ordinary file that really lies in `folder` and has at most 200 kB. It fails only when the
 * file is not there or the disk refuses.
 */
export const readProjectFile = Effect.fn("readProjectFile")(function* (
  folder: string,
  name: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const real = yield* fs.realPath(path.join(folder, name));
  const not = (why: "outside" | "notAFile" | "tooLarge"): ProjectFile => ({ why });
  if (!isInside(path, real, yield* fs.realPath(folder))) return not("outside");
  const { type, size } = yield* fs.stat(real);
  if (type !== "File") return not("notAFile");
  if (size > LARGEST_FILE) return not("tooLarge");
  // Some files say a smaller size than they have, or grow in the meantime.
  const bytes = yield* Stream.mkUint8Array(fs.stream(real, { bytesToRead: LARGEST_FILE + 1 }));
  if (bytes.length > LARGEST_FILE) return not("tooLarge");
  const file: ProjectFile = { text: new TextDecoder().decode(bytes) };
  return file;
});
