// What only the folder of a run holds, and how the server starts after it was removed in part or never.
import { describe, expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as SqlClient from "effect/sql/SqlClient";

import { sizeOf } from "../src/folder-size.ts";
import { finish } from "./second-path.ts";
import { makeTestPlace, watchUntil } from "./testkit.ts";

import {
  holdsIn,
  inDatabase,
  listOf,
  stateOf,
  type Statement,
  test,
  withChange,
} from "./old-folders.ts";

describe("work that no file shows", () => {
  test(
    "is never called safe, and is part of what the person saw",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* finish(place, server);
      const seen = yield* stateOf(server, runId);
      expect(yield* holdsIn(server)).toEqual(["first: nothing"]);
      const { changes } = place.folders;
      const withStash = (folder: string) =>
        Effect.map(changes(folder), (one) => ({ ...one, holdsMore: true as const }));
      Object.assign(place.folders, { changes: withStash });
      expect(yield* holdsIn(server)).toEqual(["first: unknown"]);
      const refused = yield* Effect.flip(server.removeOldFolder({ runId, seen }));
      expect(refused.message).toBe("The files of this run are others than you saw in the list.");
      yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
      expect(yield* listOf(server)).toEqual([]);
    }),
  );

  test(
    "counts a link as nothing, however large the file is that it leads to",
    Effect.fnUntraced(function* (place) {
      const fs = yield* FileSystem.FileSystem;
      const folder = `${place.project}/small`;
      yield* fs.makeDirectory(folder);
      yield* fs.writeFileString(`${place.project}/large`, "x".repeat(1_000_000));
      yield* fs.symlink(`${place.project}/large`, `${folder}/link`);
      expect(yield* sizeOf(folder)).toBe(0);
    }, Effect.provide(NodeServices.layer)),
  );
});

describe("the app started again", () => {
  const reopened = (what: string, statements: (sql: SqlClient.SqlClient) => readonly Statement[]) =>
    it.live(what, () =>
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const { workId, runId } = yield* place.whileOpen((server) => withChange(place, server));
        yield* inDatabase(place, (sql) => Effect.all(statements(sql)));
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { runs } = yield* watchUntil(server, workId, () => true);
            expect(runs).toMatchObject([{ runId, state: "done" }]);
            expect(runs[0]?.folderRemoved).toBeUndefined();
            expect(yield* holdsIn(server)).toEqual(["first: changes"]);
            expect((yield* server.toMerge({ runId })).files).toHaveLength(1);
            yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
            yield* watchUntil(server, workId, (one) => one.runs[0]?.folderRemoved === true);
            const details = yield* server.stepDetails({ runId, stepId: "build", round: null });
            expect(details.changedFiles.length).toBeGreaterThan(0);
          }),
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    );

  reopened("takes back a removal that was cut off before it touched the folder", (sql) => [
    sql`UPDATE runs SET folder_removed = 'begun'`,
  ]);
  reopened("shows the runs of the version before, which knew no removed folders", (sql) => [
    sql`ALTER TABLE runs DROP COLUMN folder_removed`,
    sql`DROP TABLE kept_changes`,
    sql`DELETE FROM combraton_server_migrations WHERE name = 'old_folders'`,
  ]);
});
