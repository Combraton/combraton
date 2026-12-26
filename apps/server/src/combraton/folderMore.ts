// Finds work in the repository of a run that is in none of its files.
import * as Effect from "effect/Effect";

import { holdsOwnCommits } from "./folderFetched.ts";
import { askGit, failed, git } from "./folderGit.ts";
import { projectOf, type RunRepository } from "./folderRepository.ts";
import { changedSubmodules, fetchedIn } from "./folderSubmodules.ts";

const linesOf = (text: string) => text.split("\n").filter((line) => line !== "");

/** The commits that a stash, a branch or a tag stands on, and all that the run ever stood on. */
const findTips = Effect.fnUntraced(function* (cwd: string) {
  // All names of the app itself begin like this, also those that a chat makes after each answer.
  const named = ["--ignore-missing", "--no-walk", "--exclude=refs/combraton/*", "--all"];
  const now = yield* git({ cwd, args: ["rev-list", ...named] });
  // A branch that was deleted, and a detached HEAD that was left again, are only in here.
  const before = yield* git({ cwd, args: ["rev-list", "--walk-reflogs", "HEAD"] });
  return [...new Set([...linesOf(now), ...linesOf(before)])];
});

/** Those commits that the person's repository does not have. */
const notInProject = Effect.fnUntraced(function* (run: RunRepository, commits: readonly string[]) {
  const cwd = yield* projectOf(run.top);
  if (cwd === null) return yield* failed("Nobody knows the project of this run.");
  const { stdout } = yield* askGit({
    cwd,
    args: ["cat-file", "--batch-check"],
    // A project that was cloned in part must not ask its server for them.
    env: { GIT_NO_LAZY_FETCH: "1" },
    stdin: `${commits.join("\n")}\n`,
  });
  const answers = linesOf(stdout);
  if (answers.length !== commits.length) return yield* failed("Git did not name all commits.");
  return answers.filter((line) => line.endsWith(" missing")).map((line) => line.split(" ")[0]);
});

const hasWorktree = (cwd: string) =>
  git({ cwd, args: ["worktree", "list", "--porcelain"] }).pipe(
    Effect.map((list) => linesOf(list).filter((line) => line.startsWith("worktree ")).length > 1),
  );

/**
 * Whether a run can have work that its files do not show: a stash, commits that are neither in its
 * `HEAD` nor in the person's repository, a worktree, or commits in a submodule. It is also `true` when nobody can tell.
 */
const holdsMore = Effect.fn("combraton.folders.holdsMore")(
  function* (run: RunRepository) {
    const cwd = run.top;
    if (yield* hasWorktree(cwd)) return true;
    if (yield* holdsOwnCommits(run, yield* fetchedIn(run))) return true;
    const own = yield* notInProject(run, yield* findTips(cwd));
    if (own.length === 0) return false;
    const stdin = `${own.join("\n")}\n^HEAD\n`;
    return (yield* git({ cwd, args: ["rev-list", "--max-count=1", "--stdin"], stdin })) !== "";
  },
  Effect.catch((error) =>
    Effect.logWarning("Nobody can tell what else is in the folder of a run", { error }).pipe(
      Effect.as(true),
    ),
  ),
);

/** What a run did that is in none of its files. Each part is only there when there is something. */
export const besideFiles = Effect.fn("combraton.folders.besideFiles")(function* (
  run: RunRepository,
) {
  const submodules = yield* changedSubmodules(run).pipe(
    Effect.catch((error) =>
      Effect.logWarning("Nobody can tell what changed in the submodules of a run", { error }).pipe(
        Effect.as(null),
      ),
    ),
  );
  const isMore = submodules === null || (yield* holdsMore(run));
  return {
    ...(submodules === null || submodules.length === 0 ? {} : { submodulesChanged: submodules }),
    ...(isMore ? { holdsMore: true as const } : {}),
  };
});
