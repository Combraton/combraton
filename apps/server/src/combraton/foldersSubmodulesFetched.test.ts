// Submodules that the command that prepares a run fetched, and names that are hard to compare.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make folders and look at files themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { placeOf } from "./folderGit.ts";
import { lockRepository } from "./folderRepository.ts";
import { addSubmodule, makeNotFetched, prepareCommand } from "./folderSubmodules.testkit.ts";
import {
  git,
  layerFolders,
  makeProject,
  makeRun,
  namesChanged,
  pins,
  readRemote,
  settingsOf,
  sumsOf,
  tryGit,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

it.live(
  "turns pushing off in every submodule that the command fetched, also in one inside another",
  () =>
    Effect.gen(function* () {
      const { home, remotes } = yield* makeNotFetched;
      const before = [sumsOf(home), ...remotes.map(sumsOf)];
      const { folder } = yield* makeRun(home, { prepareCommand });
      for (const [at, name] of ["libs/other", "libs/other/deep"].entries()) {
        const sub = NodePath.join(folder, name);
        const remote = remotes[at] ?? "";
        const all = yield* settingsOf(sub);
        expect(all).toEqual([...new Set(all)]);
        const branches = yield* readRemote(remote);
        write(sub, "kept.txt", "by the agent\n");
        const who = ["-c", "user.name=An Agent", "-c", "user.email=agent@example.com"];
        yield* git(sub, ...who, "commit", "--quiet", "-am", "By the agent");
        for (const to of ["origin", remote]) {
          const pushed = yield* tryGit(sub, "push", to, "HEAD:refs/heads/from-agent");
          expect(pushed.exitCode).not.toBe(0);
        }
        expect(yield* readRemote(remote)).toBe(branches);
      }
      const after = [sumsOf(home), ...remotes.map(sumsOf)];
      expect(after.map((sums, at) => namesChanged(before[at] ?? {}, sums))).toEqual([pins, [], []]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "has the last word in a submodule whose settings include others",
  () =>
    Effect.gen(function* () {
      const { home } = yield* makeNotFetched;
      const include = "git -C libs/other config include.path ../theirs";
      const theirs = "git config --file .git/modules/libs/theirs core.hooksPath theirs";
      const command = [prepareCommand, include, theirs].join(" && ");
      const { folder } = yield* makeRun(home, { prepareCommand: command });
      const sub = NodePath.join(folder, "libs/other");
      const hooks = git(sub, "config", "core.hooksPath");
      expect(yield* git(sub, "config", "--get-all", "core.hooksPath")).toContain("theirs\n");
      expect(yield* hooks).toMatch(/modules.libs.other.hooks\n$/);
      yield* lockRepository(yield* placeOf(folder), sub);
      expect(yield* hooks).toMatch(/modules.libs.other.hooks\n$/);
      const all = yield* settingsOf(sub);
      expect(all).toEqual([...new Set(all)]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "writes nothing into a repository elsewhere that the command brought in",
  () =>
    Effect.gen(function* () {
      const { home } = yield* makeNotFetched;
      const { folder: elsewhere } = yield* makeProject();
      const place = "libs/other";
      const here = onWindows ? "%CD%" : "$PWD";
      const command = `git -C "${elsewhere}" worktree add --quiet --detach "${here}/${place}"`;
      yield* makeRun(home, { prepareCommand: command });
      expect(yield* git(elsewhere, "config", "--local", "--list")).not.toContain("hookspath");
      expect(NodeFS.existsSync(NodePath.join(elsewhere, ".git/hooks/pre-push"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live.each(["kept.txt", "new.txt"])(
  "names a fetched submodule when an agent changes %s in the one inside it",
  (name) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home } = yield* makeNotFetched;
      const { folder } = yield* makeRun(home, { prepareCommand });
      const nothing = { linesLost: [], filesLost: [], hasMovedOn: false };
      expect(yield* folders.mergeRisks({ folder, projectFolder: home })).toEqual(nothing);
      write(folder, `libs/other/deep/${name}`, "by the agent\n");
      expect(yield* folders.mergeRisks({ folder, projectFolder: home })).toEqual({
        ...nothing,
        submodulesChanged: ["libs/other"],
      });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "starts where a file and a folder of a submodule changed places",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const { folder: other } = yield* makeProject();
      yield* addSubmodule(home, other, "vendor");
      const sub = NodePath.join(home, "vendor");
      NodeFS.rmSync(NodePath.join(sub, "kept.txt"));
      write(sub, "kept.txt/inner.txt", "by the person\n");
      NodeFS.rmSync(NodePath.join(sub, "src"), { recursive: true });
      write(sub, "src", "a file now\n");
      // The command turns one of them round again.
      const command = `sh -c "rm -r vendor/kept.txt && echo prepared > vendor/kept.txt"`;
      const { folder } = yield* makeRun(home, { prepareCommand: command });
      const risks = folders.mergeRisks({ folder, projectFolder: home });
      expect(yield* risks).not.toHaveProperty("submodulesChanged");
      // A folder with the same name as the submodule has nothing to do with the rules of the run.
      write(folder, "vendor/vendor/new.txt", "by the agent\n");
      expect(yield* risks).toHaveProperty("submodulesChanged", ["vendor"]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
