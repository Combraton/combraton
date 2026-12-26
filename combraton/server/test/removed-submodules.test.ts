// What a run changed in a submodule is only in its folder, so nobody may take that folder for empty.
import { RunnerError } from "@combraton/runner";
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { holdsIn, listOf, stateOf, test, withChange } from "./old-folders.ts";
import { finish } from "./second-path.ts";
import type { TestPlace } from "./testkit.ts";

const sentence =
  "This work changed something in the submodule libs/other. That does not come into your folder, so what worked here may not work there.";

/** Lets the folders say from now on what the real ones say when a run changed a submodule. */
const changeSubmodule = ({ folders }: TestPlace) => {
  const { changes, mergeRisks } = folders;
  const more = { submodulesChanged: ["libs/other"] };
  Object.assign(folders, {
    changes: (folder: string) => Effect.map(changes(folder), (one) => ({ ...one, ...more })),
    mergeRisks: Effect.fnUntraced(function* (merge: Parameters<typeof mergeRisks>[0]) {
      const fs = yield* FileSystem.FileSystem;
      if (yield* fs.exists(merge.folder)) return { ...(yield* mergeRisks(merge)), ...more };
      return yield* new RunnerError({ why: "folderMissing", message: "This folder is gone." });
    }),
  });
};

describe("a run that changed something in a submodule", () => {
  test(
    "is never called empty, and its receipt names the submodule also without the folder",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* finish(place, server);
      const before = yield* stateOf(server, runId);
      expect(yield* holdsIn(server)).toEqual(["first: nothing"]);
      changeSubmodule(place);
      expect(yield* holdsIn(server)).toEqual(["first: unknown"]);
      const refused = yield* Effect.flip(server.removeOldFolder({ runId, seen: before }));
      expect(refused.message).toBe("The files of this run are others than you saw in the list.");
      expect((yield* server.receipt({ runId })).notProved).toContain(sentence);

      yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
      expect(yield* listOf(server)).toEqual([]);
      const { notProved } = yield* server.receipt({ runId });
      expect(notProved.filter((line) => line === sentence)).toHaveLength(1);
    }),
  );

  test(
    "is not safe to remove after a merge either, and the receipt keeps its sentence",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* withChange(place, server);
      changeSubmodule(place);
      expect(yield* holdsIn(server)).toEqual(["first: changes"]);
      const { state } = yield* server.toMerge({ runId });
      yield* server.merge({ runId, seen: state });
      expect(yield* holdsIn(server)).toEqual(["first: unknown"]);
      yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
      const { notProved } = yield* server.receipt({ runId });
      expect(notProved.filter((line) => line === sentence)).toHaveLength(1);
    }),
  );
});
