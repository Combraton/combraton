// Work in the repository of a run that is in none of its files, so that nobody takes the folder for empty.
import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { git, layerFolders, makeProject, makeRun, mergeSeen, runIn } from "./folderTestkit.ts";

const slow = 60_000;
const commit = (name: string) => `echo more > ${name} && git add ${name} && git commit -qm ${name}`;

/** A run that was merged. Then an agent does this in its folder. */
const holdsMoreAfter = Effect.fnUntraced(function* (command: string) {
  const { folder: home } = yield* makeProject();
  yield* git(home, "checkout", "--quiet", "-b", "side");
  runIn(home, commit("side.txt"));
  yield* git(home, "checkout", "--quiet", "main");
  const { folder } = yield* makeRun(home);
  runIn(folder, commit("by-agent.txt"));
  yield* mergeSeen({ folder, projectFolder: home });
  // The person's own branches are no work of the run, also when they are gone by now.
  yield* git(home, "branch", "-D", "side");
  runIn(folder, command);
  return (yield* (yield* RunFolders).changes(folder)).holdsMore ?? false;
});

const test = (name: string, command: string, holdsMore: boolean) =>
  it.live(
    name,
    () =>
      Effect.gen(function* () {
        expect(yield* holdsMoreAfter(command)).toBe(holdsMore);
      }).pipe(Effect.scoped, Effect.provide(layerFolders)),
    slow,
  );

test("holds no more than its files when an agent only committed them", "true", false);
test(
  "holds no more when the app or a merge kept a point of its own there",
  `git update-ref refs/combraton/orchestration-v2/checkpoints/a/turn/1 $(git commit-tree -m x HEAD^{tree})`,
  false,
);
test(
  "holds no more when all commits of a detached HEAD are in the files of now",
  `git checkout -q --detach && ${commit("detached.txt")}`,
  false,
);
test("holds more with a stash", "echo stashed > kept.txt && git stash -q", true);
test(
  "holds more with a branch that was left again",
  `git checkout -q -b try && ${commit("only-here.txt")} && git checkout -q main`,
  true,
);
test(
  "holds more with such a branch that was deleted",
  `git checkout -q -b try && ${commit("only-here.txt")} && git checkout -q main && git branch -qD try`,
  true,
);
test(
  "holds more with commits of a detached HEAD that was left again",
  `git checkout -q --detach && ${commit("only-here.txt")} && git checkout -q main`,
  true,
);
test("holds more with a worktree of its own", "git worktree add -q -b two ../two", true);
test("holds more when nobody can tell", "git checkout -q --orphan empty", true);
