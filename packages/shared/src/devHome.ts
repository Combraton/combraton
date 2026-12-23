/** Where data lives. Worktrees keep their own, so a dev server never opens the live database. */

import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as HostProcess from "./HostProcess.ts";
import { isInT3DataFolder, t3DataFolderRefusal } from "./t3DataFolder.ts";

/** Our data folder, in the home folder or a worktree. Not Combraton's, so both apps can run. */
export const DATA_FOLDER_NAME = ".combraton";

/** The data folder asked for lies in Combraton's, which would let us change that app's data. */
export class T3DataFolderRefusedError extends Schema.TaggedError<T3DataFolderRefusedError>()(
  "T3DataFolderRefusedError",
  { folder: Schema.String },
) {
  override get message(): string {
    return t3DataFolderRefusal(this.folder);
  }
}

/** Gives `path` back, or fails when it reaches Combraton's data folder. */
export const refuseT3DataFolder = Effect.fn("devHome.refuseT3DataFolder")(function* (path: string) {
  if (isInT3DataFolder(path, yield* HostProcess.HomeDirectory)) {
    return yield* new T3DataFolderRefusedError({ folder: path });
  }
  return path;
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
export const resolveWorktreeCombratonHome = Effect.fn("devHome.resolveWorktreeCombratonHome")(
  function* (
    cwd: string,
  ): Effect.fn.Return<string | undefined, never, FileSystem.FileSystem | Path.Path> {
    const worktreePath = yield* resolveGitWorktreePath(cwd);
    if (worktreePath === undefined) {
      return undefined;
    }
    const path = yield* Path.Path;
    return path.join(worktreePath, DATA_FOLDER_NAME);
  },
);
