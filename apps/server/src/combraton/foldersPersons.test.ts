// The files that the person had changed and not committed when a run began.
// oxlint-disable effecttsgo/node-builtin-import -- the test removes a file itself
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { layerFolders, makeProject, makeRun, write } from "./folderTestkit.ts";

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
