// The files that the person had changed and not committed when a run began.
// oxlint-disable effecttsgo/node-builtin-import -- the test removes a file itself
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  layerFolders,
  layerFoldersIn,
  makeProject,
  makeRun,
  read,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

it.live(
  "are known by name in every path, and never those of an agent or ignored ones",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const clean = yield* makeRun(home);
      expect(yield* folders.personsFiles(clean.folder)).toEqual([]);

      write(home, "changed.txt", "by the person\n");
      write(home, "open é.txt", "by the person\n");
      write(home, "ignored.log", "by the person\n");
      NodeFS.rmSync(NodePath.join(home, "kept.txt"));
      const { folder } = yield* makeRun(home, { runId: "run-2" });
      write(folder, "by the agent.txt", "new\n");
      const theirs = ["changed.txt", "kept.txt", "open é.txt"];
      expect(yield* folders.personsFiles(folder)).toEqual(theirs);

      const from = yield* folders.save(folder);
      const second = yield* makeRun(home, { runId: "run-3", from });
      expect(yield* folders.personsFiles(second.folder)).toEqual(theirs);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

/** What an agent sees of a diff: only the lines that came or went. */
const linesOf = (diff: string) => diff.split("\n").filter((line) => /^[-+](?![-+])/.test(line));

it.live(
  "are told apart from the new work by the commands in a brief, in every path and after a restart",
  () =>
    Effect.gen(function* () {
      const { folder: home, parent } = yield* makeProject();
      write(home, "changed.txt", "changed\nsecond line\nby the person\n");
      write(home, "open é.txt", "by the person\n");
      const restarted = layerFoldersIn(NodePath.join(parent, "data"));
      const theirs = read(home, "changed.txt") ?? "";

      const look = Effect.fnUntraced(function* (folder: string) {
        const diff = (...what: readonly string[]) =>
          Effect.map(git(folder, "diff", ...what), linesOf);
        expect(yield* diff("refs/combraton/start", "--", "changed.txt")).toEqual(["+by the agent"]);
        // Why a brief warns of this: git takes the name for a file and says nothing.
        const wrong = yield* diff("--", "refs/combraton/start", "--", "changed.txt");
        expect(wrong).toContain("+by the person");
        // Git compares only files that were added to it, so this one looks deleted.
        expect(yield* diff("refs/combraton/start", "--", ".")).toEqual([
          "+by the agent",
          "-by the person",
        ]);
        const one = ["refs/combraton/start:./open é.txt", "./open é.txt"];
        expect(yield* diff(...one)).toEqual([]);
        // Both files are new for git, but only one of them is new since the start.
        const plain = ["-c", "core.quotePath=false"];
        expect(yield* git(folder, ...plain, "status", "--short")).toBe(
          ' M changed.txt\n?? new.txt\n?? "open é.txt"\n',
        );
        const list = ["ls-tree", "-r", "--name-only", "refs/combraton/start"];
        const known = (yield* git(folder, ...plain, ...list)).split("\n");
        expect(known).toContain("open é.txt");
        expect(known).not.toContain("new.txt");
      });

      const first = yield* Effect.gen(function* () {
        const { folder } = yield* makeRun(home);
        write(folder, "changed.txt", `${theirs}by the agent\n`);
        write(folder, "new.txt", "by the agent\n");
        yield* look(folder);
        return { folder, from: yield* (yield* RunFolders).save(folder) };
      }).pipe(Effect.provide(restarted, { local: true }));
      yield* Effect.gen(function* () {
        expect((yield* makeRun(home)).folder).toBe(first.folder);
        yield* look(first.folder);
        const second = yield* makeRun(home, { runId: "run-2", from: first.from });
        yield* look(second.folder);
      }).pipe(Effect.provide(restarted, { local: true }));
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "are compared by the command in a brief whatever their name is",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      const names = ["$HOME.tsx", "a`id`.txt", "it's.txt", "-dash.txt", "a b.txt"];
      // Windows takes no such name.
      if (!onWindows) names.push('say "hi".txt');
      for (const name of names) write(home, name, "by the person\n");
      const { folder } = yield* makeRun(home);
      for (const name of names) {
        write(folder, name, "by the person\nby the agent\n");
        const written = name.replaceAll("'", "'\\''");
        const command = `git diff 'refs/combraton/start:./${written}' './${written}'`;
        const diff = NodeChildProcess.execFileSync("sh", ["-c", command], { cwd: folder });
        expect(linesOf(diff.toString()), name).toEqual(["+by the agent"]);
      }
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
