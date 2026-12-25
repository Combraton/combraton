// What the folder of an old run says about submodules, before the person removes it.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at files themselves
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { makeNotFetched, prepareCommand } from "./folderSubmodules.testkit.ts";
import { git, layerFolders, makeRun, namesChanged, runIn, sumsOf, write } from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
it.live.each([
  ["copied", null],
  ["fetched", prepareCommand],
] as const)(
  "calls a run with a %s submodule empty until something changes there, and removes only the run",
  ([, command]) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, remotes } = yield* makeNotFetched;
      if (command === null) runIn(home, prepareCommand);
      const before = [home, ...remotes].map(sumsOf);
      const { folder } = yield* makeRun(home, { prepareCommand: command });
      const { state, ...rest } = yield* folders.changes(folder);
      expect(rest).toEqual({ files: [] });
      write(folder, "libs/other/deep/kept.txt", "by the agent\n");
      expect(yield* folders.changes(folder)).toEqual({
        state,
        files: [],
        submodulesChanged: ["libs/other"],
      });
      yield* folders.remove(folder);
      const after = [home, ...remotes].map(sumsOf);
      const changed = after.map((sums, at) => namesChanged(before[at] ?? {}, sums));
      // Git leaves the empty folders of the name that kept the run's commit.
      expect(changed.flat().filter((name) => !name.startsWith(".git/refs/combraton"))).toEqual([]);
      expect(yield* git(home, "for-each-ref", "refs/combraton")).toBe("");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

const who = "git -c user.name=Agent -c user.email=agent@example.com";

it.live.each([
  ["a stash", `echo more > kept.txt && ${who} stash -q`],
  ["a commit that was left again", `${who} commit -q --allow-empty -m x && git checkout -q @{1}`],
] as const)(
  "says that a run holds more with %s in a fetched submodule",
  ([, command]) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home } = yield* makeNotFetched;
      const { folder } = yield* makeRun(home, { prepareCommand });
      runIn(NodePath.join(folder, "libs/other/deep"), command);
      const { files, submodulesChanged, holdsMore } = yield* folders.changes(folder);
      expect({ files, submodulesChanged, holdsMore }).toEqual({ files: [], holdsMore: true });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
