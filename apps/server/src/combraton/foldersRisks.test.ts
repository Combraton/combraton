// What a merge would do to work of the person that git has no copy of.
// oxlint-disable effecttsgo/node-builtin-import -- the tests remove files themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { type MergeRisks, RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  layerFolders,
  makeProject,
  makeRun,
  mergeSeen,
  readProject,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 120_000 };
const nothing: MergeRisks = { linesLost: [], filesLost: [], hasMovedOn: false };
const committed = "export const split = 1;\n\nexport const last = 3;\n";
const open = "export const split = 1;\nexport const total = 2;\n\nexport const last = 3;\n";

const old = "function old() {\n  return 1;\n}\n";
const persons = "function mine() {\n// 数\n  return 2;\n}\n";

/** A project in which the person has written a line and a file, and committed neither. */
const makeOpenWork = Effect.gen(function* () {
  const { folder } = yield* makeProject();
  write(folder, "split.mjs", committed);
  write(folder, "shared.mjs", old);
  yield* git(folder, "add", "--all");
  yield* git(folder, "commit", "--quiet", "-m", "Split");
  write(folder, "split.mjs", open);
  write(folder, "shared.mjs", `${old}${persons}`);
  write(folder, "notes é.md", "never committed\n");
  return folder;
});

const remove = (folder: string, name: string) => NodeFS.rmSync(NodePath.join(folder, name));

const cases: Record<string, readonly [(folder: string) => void, Partial<MergeRisks>]> = {
  "nothing when a run only adds": [
    (folder) => {
      write(folder, "split.mjs", `${open}export const more = 4;\n`);
      write(folder, "notes é.md", "never committed\nand more\n");
      write(folder, "new.txt", "new\n");
    },
    {},
  ],
  "nothing when a run takes away what git still has": [
    (folder) => {
      write(folder, "split.mjs", "export const total = 2;\n");
      remove(folder, "kept.txt");
    },
    {},
  ],
  "nothing when a line only moved": [
    (folder) => write(folder, "split.mjs", `${committed}export const total = 2;\n`),
    {},
  ],
  "nothing when only a sign that many lines share is fewer": [
    // The person's own function stays, and one that git still has goes with its last line.
    (folder) => write(folder, "shared.mjs", `${persons}const end = 1;\n`),
    {},
  ],
  "nothing when a file only got another name": [
    (folder) => {
      for (const [from, to] of [
        ["notes é.md", "new name.md"],
        ["split.mjs", "parts/split.mjs"],
      ] as const) {
        const text = NodeFS.readFileSync(NodePath.join(folder, from));
        remove(folder, from);
        write(folder, to, text);
      }
    },
    {},
  ],
  "a line without a Latin letter": [
    (folder) => write(folder, "shared.mjs", `${old}${persons.replace("// 数\n", "")}`),
    { linesLost: ["shared.mjs"] },
  ],
  "lines that are gone": [
    (folder) => write(folder, "split.mjs", `${committed}export const more = 4;\n`),
    { linesLost: ["split.mjs"] },
  ],
  "lines that are gone with their file": [
    (folder) => remove(folder, "split.mjs"),
    { linesLost: ["split.mjs"] },
  ],
  "lines of a file that was never committed": [
    (folder) => write(folder, "notes é.md", "other\n"),
    { linesLost: ["notes é.md"] },
  ],
  "a file that is gone and was never committed": [
    (folder) => remove(folder, "notes é.md"),
    { filesLost: ["notes é.md"] },
  ],
};

it.live.each(Object.entries(cases))(
  "names %s, on both paths",
  ([, [work, risks]]) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const projectFolder = yield* makeOpenWork;
      const before = yield* readProject(projectFolder);
      const first = yield* makeRun(projectFolder);
      expect(yield* folders.mergeRisks({ folder: first.folder, projectFolder })).toEqual(nothing);
      const from = yield* folders.save(first.folder);
      const second = yield* makeRun(projectFolder, { runId: "run-2", from });
      for (const { folder } of [first, second]) {
        work(folder);
        // What an agent commits is as new as the rest.
        if (folder === second.folder) {
          yield* git(folder, "add", "--all");
          yield* git(folder, "commit", "--quiet", "-m", "Work");
        }
        const found = yield* folders.mergeRisks({ folder, projectFolder });
        expect(found).toEqual({ ...nothing, ...risks });
      }
      expect(yield* readProject(projectFolder)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "warns of a file that git shows no lines of",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const projectFolder = yield* makeOpenWork;
      write(projectFolder, "picture.png", new Uint8Array([0, 1, 2]));
      const { folder } = yield* makeRun(projectFolder);
      write(folder, "picture.png", new Uint8Array([0, 1, 3]));
      const found = yield* folders.mergeRisks({ folder, projectFolder });
      expect(found).toEqual({ ...nothing, linesLost: ["picture.png"] });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "says that the person's folder has moved on, but not for the files of the run or ignored ones",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: projectFolder } = yield* makeProject();
      const { folder } = yield* makeRun(projectFolder);
      const moved = Effect.map(
        folders.mergeRisks({ folder, projectFolder }),
        ({ hasMovedOn }) => hasMovedOn,
      );
      yield* git(projectFolder, "checkout", "--quiet", "-b", "other");
      write(projectFolder, "config.mjs", "other name\n");
      // Nothing would come over, so nothing can go wrong with it.
      expect(yield* moved).toBe(false);
      write(folder, "use.mjs", "needs config\n");
      write(folder, "changed.txt", "by the run\n");
      expect(yield* moved).toBe(true);
      yield* git(projectFolder, "add", "--all");
      yield* git(projectFolder, "commit", "--quiet", "-m", "Another branch");
      expect(yield* moved).toBe(true);
      yield* git(projectFolder, "checkout", "--quiet", "main");
      expect(yield* moved).toBe(false);
      write(projectFolder, "changed.txt", "by the person\n");
      write(projectFolder, ".env", "SECRET=2\n");
      write(projectFolder, "a.log", "ignored\n");
      expect(yield* moved).toBe(false);
      write(projectFolder, "kept.txt", "edited\n");
      expect(yield* moved).toBe(true);
      yield* git(projectFolder, "checkout", "--", "kept.txt", "changed.txt");
      expect(yield* mergeSeen({ folder, projectFolder })).toMatchObject({ merged: true });
      expect(yield* moved).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
