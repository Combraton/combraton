// What the question before "Keep as a branch" says of the person: which of their lines go along that they
// had not committed, whose name the commit has, and that it has no signature.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as VcsProcess from "../vcs/VcsProcess.ts";
import { keepBranch, lookAtBranch } from "./branchKeep.ts";
import { git, layerFolders, makeEdits, makeProject, makeRun, write } from "./folderTestkit.ts";

const words = "Mend it";
const slow = { timeout: 60_000 };

/** A project as `edit` leaves it, and the folder of a run that then began in it. */
const begin = Effect.fn("begin")(function* (edit: typeof makeEdits) {
  const { folder: projectFolder } = yield* makeProject();
  yield* edit(projectFolder);
  return { projectFolder, folder: (yield* makeRun(projectFolder)).folder };
});

it.live.each([
  ["with other spaces before it", "const password = 'hunter2';", "\t  const password = 'hunter2';"],
  ["though it is short", "pw=1", "pw=1"],
  ["though it is short and holds signs", "a.*b", "  a.*b "],
])(
  "names a file into which an agent copied an uncommitted line, %s",
  ([, typed, copied]) =>
    Effect.gen(function* () {
      const which = yield* begin((home) =>
        Effect.sync(() => write(home, "kept.txt", `kept\nsecond line\n${typed}\n`)),
      );
      write(which.folder, "other.txt", `one\n${copied}\n`);
      write(which.folder, "third.txt", "nothing of theirs, but aXXb and pw=12\n");
      const { uncommitted, leftOut } = yield* lookAtBranch({ ...which, words: "Mend it" });
      expect({ uncommitted, leftOut }).toEqual({ uncommitted: ["other.txt"], leftOut: true });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "does not take a line for theirs that the last commit has too",
  () =>
    Effect.gen(function* () {
      const which = yield* begin(
        Effect.fnUntraced(function* (home: string) {
          write(home, "kept.txt", "try:\n    a_longer_line_of_code()\n");
          yield* git(home, "commit", "--quiet", "--all", "-m", "Second");
          write(home, "changed.txt", "  try:\na_longer_line_of_code()\nonly of the person\n");
        }),
      );
      write(which.folder, "other.txt", "try:\n  a_longer_line_of_code()\n");
      const { uncommitted } = yield* lookAtBranch({ ...which, words: "Mend it" });
      expect(uncommitted).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "has the names that git itself would use, and says that nothing is signed",
  () =>
    Effect.gen(function* () {
      const settings = [
        ["author.name", "Work Name"],
        ["author.email", "work@corp.example"],
        ["commit.gpgsign", "true"],
        ["user.signingkey", "/nowhere/key"],
      ] as const;
      const which = yield* begin(
        Effect.fnUntraced(function* (home: string) {
          for (const [name, value] of settings) yield* git(home, "config", name, value);
        }),
      );
      write(which.folder, "kept.txt", "by the agent\n");
      const look = yield* lookAtBranch({ ...which, words: "Mend it" });
      const by = "Work Name <work@corp.example>, committed by A Person <person@example.com>";
      expect(look).toMatchObject({ by, unsigned: true });
      const { branch, state: seen } = look;
      yield* keepBranch({ ...which, seen, branch, message: "Mend it" });
      const format = "--format=%an <%ae>, committed by %cn <%ce>";
      expect((yield* git(which.projectFolder, "log", "-1", format, branch)).trim()).toBe(by);
      expect(yield* lookAtBranch({ ...which, words: "Mend it" })).toMatchObject({
        by,
        isKept: true,
        unsigned: true,
      });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "finds the branch, and proposes no second one, when it is made in the middle of the look",
  () =>
    Effect.gen(function* () {
      const which = yield* begin(() => Effect.void);
      write(which.folder, "kept.txt", "by the agent\n");
      const { state: seen, branch } = yield* lookAtBranch({ ...which, words });
      const services = yield* Effect.context<
        FileSystem.FileSystem | Path.Path | VcsProcess.VcsProcess
      >();
      const real = yield* VcsProcess.VcsProcess;
      const kept = keepBranch({ ...which, seen, branch, message: "Mend it" }).pipe(
        Effect.provideContext(services),
        Effect.orDie,
      );
      let lists = 0;
      const run: typeof real.run = Effect.fnUntraced(function* (call) {
        const answer = yield* real.run(call);
        if (call.args.includes("for-each-ref") && ++lists === 1) yield* kept;
        return answer;
      });
      const look = yield* lookAtBranch({ ...which, words }).pipe(
        Effect.provideService(VcsProcess.VcsProcess, { ...real, run }),
      );
      expect(lists).toBeGreaterThan(1);
      expect(look).toMatchObject({ branch, isKept: true });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
