// An agent can change the git settings of its folder. They decide neither what the list says nor
// what a merge writes into the person's folder.
import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  instead,
  layerFolders,
  makeProject,
  makeRun,
  mergeSeen,
  read,
  readFiles,
  settingsOf,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

const tricks = {
  "a filter": (folder: string) =>
    git(folder, "config", "filter.f.smudge", "sed s/agent/NOT-IN-THE-LIST/"),
  "other line ends": (folder: string) => git(folder, "config", "core.autocrlf", "true"),
  "git replace": Effect.fnUntraced(function* (folder: string) {
    write(folder, "../other", "NOT-IN-THE-LIST\n");
    const hash = (file: string) =>
      git(folder, "hash-object", "-w", "--no-filters", file).pipe(Effect.map((id) => id.trim()));
    yield* git(folder, "replace", yield* hash("kept.txt"), yield* hash("../other"));
  }),
};
const cases = Object.entries(tricks).flatMap(([what, play]) =>
  ["before", "after"].map((when) => ({ what, when, play })),
);

it.live.each(cases)(
  "merges what the list said, whatever the run's folder has set: $what, $when the list",
  ({ when, play }) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, ".gitattributes", "*.txt filter=f\n");
      yield* git(home, "config", "filter.f.clean", "cat");
      yield* git(home, "config", "filter.f.smudge", "sed s/PLACE/filled/");
      // As on many computers, where git, the person and the project have each set it.
      yield* git(home, "config", "--add", "core.autocrlf", "input");
      yield* git(home, "config", "--add", "core.autocrlf", "false");
      const { folder } = yield* makeRun(home);
      write(folder, "kept.txt", "by the agent\nPLACE\n");
      write(folder, "new.txt", "by the agent\n");
      if (when === "before") yield* play(folder);
      const { files, state: seen } = yield* folders.changes(folder);
      expect(files.map(({ patch }) => patch).join("")).toMatch(/\+by the agent\n\+PLACE\n/);
      expect(JSON.stringify(files)).not.toContain("NOT-IN-THE-LIST");
      if (when === "after") yield* play(folder);
      const merge = yield* folders.mergeInto({ folder, projectFolder: home, seen });
      expect(merge).toEqual({ merged: true, files: ["kept.txt", "new.txt"], kept: null });
      // The person's own filter does what it always does in their folder.
      expect(read(home, "kept.txt")).toBe("by the agent\nfilled\n");
      expect(read(home, "new.txt")).toBe("by the agent\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "gives a run each setting once, so that git can change it there",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      const all = yield* settingsOf(folder);
      expect(all).toEqual([...new Set(all)]);
      expect(all).toContain("core.longpaths");
      yield* git(folder, "config", "core.longpaths", "true");
      yield* git(folder, "config", "core.filemode", "false");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "gives the same list, whatever the run's folder has set for differences",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      write(folder, ".gitattributes", "*.txt diff=lie\n");
      write(folder, "kept.txt", "kept\n\nby the agent\n");
      write(folder, "src/deep ü/other.txt", "inner\nsecond line\n");
      yield* git(folder, "rm", "--quiet", "--cached", "src/deep ü/inner.txt");
      yield* git(folder, "mv", "changed.txt", "a new name.txt");
      const before = yield* folders.changes(folder);
      write(folder, "../order", "src/*\n*.txt\n");
      const settings = {
        "diff.external": "echo LIE",
        "diff.lie.command": "echo LIE",
        "diff.lie.textconv": "echo LIE",
        "diff.lie.xfuncname": "LIE",
        "diff.renames": "copies",
        "diff.noprefix": "true",
        "diff.mnemonicPrefix": "true",
        "diff.orderFile": "../order",
        "diff.context": "0",
        "diff.suppressBlankEmpty": "true",
        "diff.ignoreSubmodules": "all",
        "color.ui": "always",
        "color.diff": "always",
        "core.quotePath": "true",
      };
      for (const [name, value] of Object.entries(settings)) {
        yield* git(folder, "config", name, value);
      }
      expect(yield* folders.changes(folder)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "names a file that is too large to compare",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      write(home, "large.txt", "by the person\n".repeat(100));
      const { folder } = yield* makeRun(home);
      write(folder, "large.txt", "by the agent\n".repeat(100));
      const before = readFiles(home);
      // What Node says about a file over 2 GB.
      const tooLarge = Object.assign(new Error("2 GiB"), { code: "ERR_FS_FILE_TOO_LARGE" });
      yield* instead("readFile", () => (): Promise<never> => Promise.reject(tooLarge));
      const { message } = yield* Effect.flip(mergeSeen({ folder, projectFolder: home }));
      expect(message).toBe("This file is too large to merge: large.txt");
      expect(readFiles(home)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
