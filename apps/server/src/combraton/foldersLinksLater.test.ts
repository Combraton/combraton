// Links out of the project that are not there when a run starts, and come back or come alive in it.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make links and look at them themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  layerFolders,
  link,
  makeOutside,
  makeRun,
  readFiles,
  runIn,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

const takenOut: Record<string, (folder: string) => void> = {
  "is ignored": (folder) => {
    write(folder, ".gitignore", "data\n");
    runIn(folder, "git rm --cached --quiet data");
  },
  "is deleted": (folder) => NodeFS.rmSync(NodePath.join(folder, "data")),
  "leads somewhere else": (folder) => {
    NodeFS.rmSync(NodePath.join(folder, "data"));
    link(folder, "data", "src");
  },
};

it.live.each(Object.entries(takenOut))(
  "does not start while a link %s now, but the last commit could bring it back",
  ([, takeOut]) =>
    Effect.gen(function* () {
      const { folder, outside } = yield* makeOutside;
      const before = readFiles(outside);
      link(folder, "data", `${outside}/real`);
      yield* git(folder, "add", "--all");
      yield* git(folder, "commit", "--quiet", "-m", "A link");
      takeOut(folder);
      const { message } = yield* Effect.flip(makeRun(folder));
      expect(message).toContain(
        `has the link data, which leads to ${NodePath.join(outside, "real")}, outside`,
      );
      expect(message).toContain("Commit that the link is gone.");
      yield* git(folder, "add", "--all");
      yield* git(folder, "commit", "--quiet", "-m", "No link");
      const run = yield* makeRun(folder);
      runIn(run.folder, "git checkout -- . && git reset -q --hard && rm -rf data/*");
      expect(readFiles(outside)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "looks at the links once more after the command that prepares the folder",
  () =>
    Effect.gen(function* () {
      const { folder, outside } = yield* makeOutside;
      write(folder, ".gitignore", "cache/\n");
      link(folder, "cache/later", `${outside}/later`);
      const prepareCommand = `mkdir "${outside}/later"`;
      const copyFiles = ["cache"];
      const ticked = yield* Effect.flip(makeRun(folder, { prepareCommand, copyFiles }));
      // On Windows a link that leads nowhere is copied as one to a file. It never leads to a folder.
      const place = NodePath.join(outside, "later");
      const nobody = "Nobody can tell where this link leads:";
      expect(ticked.message).toContain(
        onWindows ? `${nobody} cache/later` : `cache/later leads to ${place}, outside`,
      );
      NodeFS.rmdirSync(NodePath.join(outside, "later"));
      link(folder, "later", `${outside}/later`);
      const tracked = yield* Effect.flip(makeRun(folder, { prepareCommand }));
      const says = [`The link later leads to ${place}, outside`, ...(onWindows ? [nobody] : [])];
      expect(says.filter((words) => tracked.message.includes(words))).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
