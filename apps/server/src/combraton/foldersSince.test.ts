// What a command did to the files of a run, by name: also of files that no patch can show.
// oxlint-disable effecttsgo/node-builtin-import -- the tests change and remove files themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { layerFolders, makeProject, makeRun, write } from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

it.live(
  "names what changed and what is new since a point, and both moments as a list does",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, ".env", "SECRET=1\n");
      const { folder } = yield* makeRun(home, { copyFiles: [".env"] });
      const at = (name: string) => NodePath.join(folder, name);
      NodeFS.writeFileSync(at("a picture.bin"), Buffer.from([0, 1, 2]));
      write(folder, "by the agent.txt", "before the command\n");
      const from = yield* folders.save(folder);
      const { state } = yield* folders.changes(folder);
      const nothing = { before: state, after: state, changed: [], added: [] };
      expect(yield* folders.since({ folder, from })).toEqual(nothing);

      write(folder, ".env", "SECRET=2\n");
      write(folder, "ignored.log", "not a file of the project\n");
      expect(yield* folders.since({ folder, from })).toEqual(nothing);

      NodeFS.writeFileSync(at("a picture.bin"), Buffer.from([0, 1, 3]));
      NodeFS.rmSync(at("kept.txt"));
      write(folder, "new é/report.txt", "fine\n");
      expect(yield* folders.since({ folder, from })).toEqual({
        before: state,
        after: (yield* folders.changes(folder)).state,
        changed: ["a picture.bin", "kept.txt"],
        added: ["new é/report.txt"],
      });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
