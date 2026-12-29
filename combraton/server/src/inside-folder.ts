// Finds a file that a page named, and refuses every one that does not lie in the folder it may see.
import { isNetworkPath, isWindowsAbsolutePath } from "@combraton-base/shared/path";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";

import { notFound, notNow, wrongInput } from "./errors.ts";

const notInside = () =>
  wrongInput("This is not a file in this folder.", "Pick a file from the list only.");

/** Nobody can say more of it now, such as on a disk that went away. */
export const cannotLook = () =>
  notNow("Nobody could look at this file.", "Look whether its disk is there, and try again.");

/** A program would wait for a pipe or a device, and never show it. */
export const noFile = () =>
  notNow("This is neither a file nor a folder.", "Look at it in a terminal.");

const refused = ({ reason }: PlatformError.PlatformError) =>
  Effect.fail(reason._tag === "NotFound" ? notFound("file") : cannotLook());

/** Whether a page wrote a whole path or one that no list of ours has, instead of a name in a folder. */
const isNoName = (path: Path.Path, name: string) =>
  name === "" ||
  /[\p{Cc}\p{Zl}\p{Zp}]/u.test(name) ||
  path.isAbsolute(name) ||
  isNetworkPath(name) ||
  isWindowsAbsolutePath(name);

/**
 * The way from a folder to something inside it, or `null` when it lies elsewhere. Both are real paths,
 * but a disk that does not tell "A" from "a" leaves the spelling as it was asked for. So each folder
 * above is compared by its number on the disk too.
 */
const wayInto = Effect.fnUntraced(function* (root: string, target: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { dev, ino } = yield* fs.stat(root);
  // The numbers of Windows are too long to be compared here: two folders could have the same one.
  const number = path.sep === "\\" ? undefined : Option.getOrUndefined(ino);
  for (let folder = target; ; folder = path.dirname(folder)) {
    if (folder === root) return path.relative(folder, target);
    const other = yield* fs.stat(folder);
    const isSame = other.dev === dev && Option.getOrUndefined(other.ino) === number;
    if (number !== undefined && isSame) return path.relative(folder, target);
    if (folder === path.dirname(folder)) return null;
  }
});

/**
 * The place of a file that a page names from `from` on. All links are followed first, and what they
 * lead to must lie in `root`. The answer has no link in it after `root`.
 */
export const placeInside = Effect.fn("placeInside")(
  function* (root: string, { from, name }: { readonly from: string; readonly name: string }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    if (isNoName(path, name)) return yield* notInside();
    const target = yield* fs.realPath(path.join(from, name));
    const way = yield* wayInto(yield* fs.realPath(root), target);
    if (way === null) return yield* notInside();
    const { type } = yield* fs.stat(target);
    if (type !== "File" && type !== "Directory") return yield* noFile();
    return path.join(root, way);
  },
  Effect.catchTags({ PlatformError: refused }),
);
