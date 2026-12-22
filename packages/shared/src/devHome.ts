/** Where data lives. Worktrees keep their own, so a dev server never opens the live database. */

import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as HostProcess from "./HostProcess.ts";

/** Our data folder, in the home folder or a worktree. Not T3 Code's, so both apps can run. */
export const DATA_FOLDER_NAME = ".combraton";

/** The data folder asked for lies in T3 Code's, which would let us change that app's data. */
export class T3DataFolderRefusedError extends Schema.TaggedError<T3DataFolderRefusedError>()(
  "T3DataFolderRefusedError",
  { folder: Schema.String },
) {
  override get message(): string {
    return `${this.folder} is inside the .t3 folder of another app, so Combraton leaves it alone. Choose another data folder.`;
  }
}

/** Where `folder` really is once links are followed, also when its last parts do not exist yet. */
const followLinks = Effect.fn("devHome.followLinks")(function* (folder: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  let existing = path.resolve(folder);
  const missing: string[] = [];
  for (;;) {
    const real = yield* fileSystem.realPath(existing).pipe(Effect.option);
    if (Option.isSome(real)) return path.join(real.value, ...missing);
    const parent = path.dirname(existing);
    if (parent === existing) return path.resolve(folder);
    missing.unshift(path.basename(existing));
    existing = parent;
  }
});

/** Gives `folder` back, or fails when it is T3 Code's folder or inside it, by any spelling or link. */
export const refuseT3DataFolder = Effect.fn("devHome.refuseT3DataFolder")(function* (
  folder: string,
) {
  const path = yield* Path.Path;
  const theirs = path.join(yield* HostProcess.HomeDirectory, ".t3");
  const forbidden = [theirs, yield* followLinks(theirs)];
  // Lower case: the usual macOS and Windows disks treat `.T3` as the same folder.
  const inside = (child: string, parent: string) =>
    `${child}${path.sep}`.toLowerCase().startsWith(`${parent}${path.sep}`.toLowerCase());
  for (const candidate of [path.resolve(folder), yield* followLinks(folder)]) {
    if (forbidden.some((parent) => inside(candidate, parent))) {
      return yield* new T3DataFolderRefusedError({ folder });
    }
  }
  return folder;
});

// Match worktrees/<name>; bare repos and GIT_COMMON_DIR need not use a directory named .git.
const pointsAtLinkedWorktree = (gitFileContents: string, path: Path.Path): boolean => {
  const gitdir = gitFileContents
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith("gitdir:"))
    ?.slice("gitdir:".length)
    .trim();
  if (gitdir === undefined || gitdir.length === 0) {
    return false;
  }
  const segments = path
    .normalize(gitdir.replaceAll("\\", "/"))
    .split(/[/\\]/)
    .filter((segment) => segment.length > 0);
  return segments.length >= 3 && segments.at(-2) === "worktrees";
};

export const resolveGitWorktreePath = Effect.fn("devHome.resolveGitWorktreePath")(function* (
  cwd: string,
): Effect.fn.Return<string | undefined, never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  let directory = path.resolve(cwd);
  for (;;) {
    const gitPath = path.join(directory, ".git");
    const info = yield* fileSystem.stat(gitPath).pipe(Effect.option);
    if (Option.isSome(info)) {
      if (info.value.type !== "File") {
        return undefined;
      }
      const contents = yield* fileSystem
        .readFileString(gitPath)
        .pipe(Effect.orElseSucceed(() => ""));
      return pointsAtLinkedWorktree(contents, path) ? directory : undefined;
    }
    const parent = path.dirname(directory);
    if (parent === directory) {
      return undefined;
    }
    directory = parent;
  }
});

/**
 * Deliberately does not require the directory to exist yet: falling back
 * because it is missing would send callers at the shared home.
 */
export const resolveWorktreeT3Home = Effect.fn("devHome.resolveWorktreeT3Home")(function* (
  cwd: string,
): Effect.fn.Return<string | undefined, never, FileSystem.FileSystem | Path.Path> {
  const worktreePath = yield* resolveGitWorktreePath(cwd);
  if (worktreePath === undefined) {
    return undefined;
  }
  const path = yield* Path.Path;
  return path.join(worktreePath, DATA_FOLDER_NAME);
});
