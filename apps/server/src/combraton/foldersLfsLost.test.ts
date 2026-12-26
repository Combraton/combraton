// Large files that Git LFS lost, or that only the run gave to it: the small text never comes instead.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at the bytes themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  bytesOf,
  large,
  makeWithLfs,
  neverDownload,
  smallText,
  withLfs,
} from "./folderLfs.testkit.ts";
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

const lostIn = (name: string) =>
  `Git has only a small text in place of these large files of the run, so nothing was changed: ${name}. Let the agent write the whole files into the folder of the run once more and try again.`;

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
      expect(message).toBe(lostIn("changed.bin"));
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
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

/** What an agent can do so that only a small text is left, which no longer belongs to Git LFS. */
const givenUp = {
  "an older one over the whole file of the person": {
    commands: "git lfs untrack '*.bin' && git checkout --quiet HEAD~1 -- changed.bin",
    name: "changed.bin",
  },
  "that of a removed file under a new name": {
    commands: "git lfs untrack '*.bin' && git show HEAD:same.bin > moved.txt && rm same.bin",
    name: "moved.txt",
  },
  "that of a file which only the run has": {
    commands: "git add added.bin && git lfs untrack '*.bin' && git show :added.bin > added.txt",
    name: "added.txt",
  },
};

for (const [what, { commands, name }] of Object.entries(givenUp)) {
  withLfs(
    `brings no small text that Git LFS no longer knows: ${what}`,
    () =>
      Effect.gen(function* () {
        const home = yield* makeWithLfs;
        write(home, "changed.bin", large());
        yield* git(home, "commit", "--quiet", "-m", "A newer one", "changed.bin");
        const { folder } = yield* makeRun(home);
        write(folder, "added.bin", large());
        runIn(folder, commands);
        expect(read(folder, name)).toContain(smallText);
        const before = sumsOf(home);
        const { message } = yield* Effect.flip(mergeSeen({ folder, projectFolder: home }));
        expect(message).toBe(lostIn(name));
        expect(namesChanged(before, sumsOf(home))).toEqual([]);
        // What the sentence says helps.
        const whole = large();
        write(folder, name, whole);
        expect((yield* mergeSeen({ folder, projectFolder: home })).merged).toBe(true);
        expect(bytesOf(home, name).equals(whole)).toBe(true);
      }).pipe(Effect.scoped, Effect.provide(layerFolders)),
    slow,
  );
}

withLfs(
  "brings a changed large file, and a small text whose large file nobody here has",
  () =>
    Effect.gen(function* () {
      const home = yield* makeWithLfs;
      const { folder } = yield* makeRun(home);
      const changed = large();
      write(folder, "changed.bin", changed);
      // As in the tests of a tool that reads such texts.
      const text = `${smallText}oid sha256:${"0123456789abcdef".repeat(4)}\nsize 12345\n`;
      write(folder, "example.txt", text);
      const files = ["changed.bin", "example.txt"];
      const merge = yield* mergeSeen({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files, kept: null });
      expect(bytesOf(home, "changed.bin").equals(changed)).toBe(true);
      expect(read(home, "example.txt")).toBe(text);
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
