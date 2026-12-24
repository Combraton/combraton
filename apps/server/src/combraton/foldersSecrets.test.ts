// What a point, the changes and a merge must hold, and what must never get into them.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make and remove files themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  layerFolders,
  makeProject,
  makeRun,
  read,
  tryGit,
  write,
  mergeSeen,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

const pointsOf = (folder: string) =>
  git(folder, "for-each-ref", "--format=%(refname)", "refs/combraton/points").pipe(
    Effect.map((text) => text.trim().split("\n")),
  );

it.live(
  "keeps a file that is ignored now before restoring an older one over it",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      write(folder, "data.csv", "first\n");
      const to = yield* folders.save(folder);
      write(folder, ".gitignore", "data.csv\n");
      write(folder, "data.csv", "later work of the agent\n");
      const before = yield* pointsOf(folder);
      expect(yield* folders.restore({ folder, to })).toEqual([".gitignore", "data.csv"]);
      expect(read(folder, "data.csv")).toBe("first\n");
      const [ref = ""] = (yield* pointsOf(folder)).filter((name) => !before.includes(name));
      yield* folders.restore({ folder, to: { folder, ref } });
      expect(read(folder, "data.csv")).toBe("later work of the agent\n");
      expect(read(folder, ".gitignore")).toBe("data.csv\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live.each([
  {
    by: "a changed .gitignore",
    show: (folder: string) =>
      Effect.sync(() => write(folder, ".gitignore", "!.env\n!config [1]/\n!config [1]/**\n")),
  },
  {
    by: "git add --force",
    show: (folder: string) => git(folder, "add", "--force", ".env", "config [1]"),
  },
])(
  "never shows, saves or merges a copied file, also after $by",
  ({ show }) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, ".gitignore", ".env\nconfig [[]1]/\n");
      write(home, ".env", "SECRET=1\n");
      write(home, "config [1]/key.txt", "SECRET=1\n");
      const copyFiles = [".env", "config [1]"];
      const { folder } = yield* makeRun(home, { copyFiles });
      expect(read(folder, "config [1]/key.txt")).toBe("SECRET=1\n");
      yield* show(folder);
      write(folder, ".env", "SECRET=2\n");
      write(folder, "kept.txt", "by the agent\n");
      const said = JSON.stringify(yield* folders.changes(folder));
      expect(said).toContain("by the agent");
      expect(said).not.toContain("SECRET");

      const from = yield* folders.save(folder);
      const kept = yield* git(folder, "ls-tree", "-r", "--name-only", from.ref);
      expect(kept).toContain("kept.txt");
      expect(kept).not.toMatch(/\.env|key\.txt/);
      const second = yield* makeRun(home, { runId: "run-2", from });
      expect(read(second.folder, ".env")).toBe(null);
      // A later path knows the names too, also when somebody puts the file there again.
      write(second.folder, ".env", "SECRET=3\n");
      yield* git(second.folder, "add", "--force", ".env");
      expect(JSON.stringify(yield* folders.changes(second.folder))).not.toContain("SECRET");

      NodeFS.rmSync(NodePath.join(home, ".env"));
      const merge = yield* mergeSeen({ folder, projectFolder: home });
      expect(merge.merged).toBe(true);
      expect(read(home, ".env")).toBe(null);
      expect(read(home, "config [1]/key.txt")).toBe("SECRET=1\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "leaves a copied file out when the point of a chat has it",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, ".env", "SECRET=1\n");
      const { folder } = yield* makeRun(home, { copyFiles: [".env"] });
      yield* git(folder, "add", "--force", ".env");
      const tree = (yield* git(folder, "write-tree")).trim();
      const commit = (yield* git(folder, "commit-tree", tree, "-m", "A chat")).trim();
      yield* git(folder, "update-ref", "refs/chat", commit);
      const from = { folder, ref: "refs/chat" };
      const second = yield* makeRun(home, { runId: "run-2", from });
      expect(read(second.folder, ".env")).toBe(null);
      expect(read(second.folder, "kept.txt")).toBe("kept\nsecond line\n");
      expect(
        (yield* tryGit(second.folder, "cat-file", "-e", `${commit}^{commit}`)).exitCode,
      ).not.toBe(0);
      write(folder, ".env", "SECRET=2\n");
      expect(yield* folders.restore({ folder, to: from })).toEqual([]);
      expect(read(folder, ".env")).toBe("SECRET=2\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "does not save, restore or merge with a repository inside, and says where it is",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      const to = yield* folders.save(folder);
      write(folder, "inner/work.txt", "work\n");
      yield* git(folder, "init", "--quiet", "inner");
      const inner = NodePath.join(folder, "inner");
      yield* git(inner, "add", "--all");
      const nobody = ["-c", "user.name=A", "-c", "user.email=a@example.com"];
      yield* git(inner, ...nobody, "commit", "--quiet", "-m", "Inner");
      const sentence =
        "There is a git repository of its own in inner, and its files cannot be kept. Remove inner/.git and try again.";
      const calls = [
        Effect.asVoid(folders.save(folder)),
        Effect.asVoid(folders.restore({ folder, to })),
        Effect.asVoid(mergeSeen({ folder, projectFolder: home })),
      ];
      for (const call of calls) {
        expect((yield* Effect.flip(call)).message).toBe(sentence);
      }
      expect(read(folder, "inner/work.txt")).toBe("work\n");
      NodeFS.rmSync(NodePath.join(inner, ".git"), { recursive: true });
      expect(yield* folders.restore({ folder, to })).toEqual(["inner/work.txt"]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
