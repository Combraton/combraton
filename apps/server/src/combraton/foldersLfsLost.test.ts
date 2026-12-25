// Large files that Git LFS lost, or that only the run gave to it: the small text never comes instead.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at the bytes themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { bytesOf, large, makeWithLfs, neverDownload, withLfs } from "./folderLfs.testkit.ts";
import {
  git,
  layerFolders,
  makeRun,
  mergeSeen,
  namesChanged,
  read,
  runIn,
  sumsOf,
  tryGit,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

/** Lets git see a file as older than its index. Else it would give the file to Git LFS once more. */
const makeOld = (folder: string, name: string) =>
  NodeFS.utimesSync(NodePath.join(folder, name), 1_000_000_000, 1_000_000_000);

withLfs(
  "never writes the small text over a whole file when the large one is lost",
  () =>
    Effect.gen(function* () {
      const home = yield* makeWithLfs;
      const { folder } = yield* makeRun(home);
      write(folder, "changed.bin", large());
      makeOld(folder, "changed.bin");
      yield* git(folder, "add", "--all");
      yield* git(folder, "commit", "--quiet", "-m", "By the agent");
      NodeFS.rmSync(NodePath.join(folder, ".git/lfs"), { recursive: true });
      const before = sumsOf(home);
      const { message } = yield* Effect.flip(mergeSeen({ folder, projectFolder: home }));
      expect(message).toBe(
        "Git has only a small text in place of these large files of the run, so nothing was changed: changed.bin. If they are still whole in the folder of the run, let the agent write them once more and try again.",
      );
      expect(namesChanged(before, sumsOf(home))).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "changes nothing when only the run gave a file to Git LFS",
  () =>
    Effect.gen(function* () {
      const home = yield* makeWithLfs;
      const { folder } = yield* makeRun(home);
      write(folder, ".git/info/attributes", "*.dat filter=lfs -text\n");
      write(folder, "added.dat", large());
      write(folder, "kept.txt", "by the agent\n");
      const before = sumsOf(home);
      const { message } = yield* Effect.flip(mergeSeen({ folder, projectFolder: home }));
      expect(message).toContain("so nothing was changed: added.dat.");
      expect(namesChanged(before, sumsOf(home))).toEqual([]);
      // A small text that is all there is, as in the tests of a tool, is a file like any other.
      NodeFS.rmSync(NodePath.join(folder, ".git/info/attributes"));
      const text = yield* git(home, "show", ":same.bin");
      write(folder, "added.dat", text);
      const files = ["added.dat", "kept.txt"];
      const merge = yield* mergeSeen({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files, kept: null });
      expect(read(home, "added.dat")).toBe(text);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "says that git lfs pull helps only for a file that the person never downloaded",
  () =>
    Effect.gen(function* () {
      const home = yield* makeWithLfs;
      yield* neverDownload(home);
      const { folder } = yield* makeRun(home);
      runIn(folder, "git mv same.bin moved.bin");
      const before = sumsOf(home);
      const { message } = yield* Effect.flip(mergeSeen({ folder, projectFolder: home }));
      expect(message).toBe(
        "Git LFS has not downloaded these large files yet, so nothing was changed: moved.bin. Run git lfs pull in your project and try again.",
      );
      expect(namesChanged(before, sumsOf(home))).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "restores nothing and says so when an agent threw a large file of the point away",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const home = yield* makeWithLfs;
      // The rule that these files are large ones is in no commit yet.
      yield* git(home, "rm", "--quiet", "--cached", ".gitattributes");
      yield* git(home, "commit", "--quiet", "-m", "Without the rule");
      const { folder } = yield* makeRun(home);
      write(folder, "added.bin", large());
      const point = yield* folders.save(folder);
      const now = large();
      write(folder, "added.bin", now);
      write(folder, "kept.txt", "by the agent\n");
      yield* git(folder, "add", "--all");
      yield* git(folder, "commit", "--quiet", "-m", "By the agent");
      yield* tryGit(folder, "lfs", "prune", "--force");
      const lost =
        "Git LFS no longer has these large files of the saved point, so nothing was changed: added.bin. A program may have removed them, for example with git lfs prune.";
      expect((yield* Effect.flip(folders.restore({ folder, to: point }))).message).toBe(lost);
      expect(bytesOf(folder, "added.bin").equals(now)).toBe(true);
      expect(read(folder, "kept.txt")).toBe("by the agent\n");
      const second = makeRun(home, { runId: "run-2", from: point });
      expect((yield* Effect.flip(second)).message).toBe(lost);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
