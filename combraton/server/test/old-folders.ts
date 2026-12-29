// The list of old folders as a test reads it, and a run that has something to lose.
import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import { it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import * as SqlClient from "effect/sql/SqlClient";
import type * as SqlError from "effect/sql/SqlError";

import type { Handlers } from "../src/index.ts";
import { finish, lastStart } from "./second-path.ts";
import { makeTestPlace, type TestPlace } from "./testkit.ts";

/** What the list says now. */
export const listOf = (server: Handlers) =>
  Effect.map(server.listOldFolders({}), ({ works }) => works);

/** What each folder in the list holds, by its path. */
export const holdsIn = (server: Handlers) =>
  Effect.map(listOf(server), (works) =>
    works.flatMap(({ folders }) => folders.map(({ path, holds }) => `${path}: ${holds}`)),
  );

/** A finished run whose agent changed one file, with where it worked. */
export const withChange = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const { workId, runId } = yield* finish(place, server);
  const { folder } = yield* lastStart(place, runId);
  const fs = yield* FileSystem.FileSystem;
  yield* fs.writeFileString(`${folder}/login.ts`, "new");
  return { workId, runId, folder };
});

/** Gives each changed file this patch, as git writes one. The fake folders do not. */
export function withPatch({ folders }: TestPlace, patch: string) {
  const { changes } = folders;
  const patched = (folder: string) =>
    Effect.map(changes(folder), ({ files, ...all }) => ({
      ...all,
      files: files.map((file) => ({ ...file, patch })),
    }));
  Object.assign(folders, { changes: patched });
}

/** The name that the list gives to the files of a run. */
export const stateOf = (server: Handlers, runId: string) =>
  Effect.map(
    listOf(server),
    (works) =>
      works.flatMap(({ folders }) => folders).find((one) => one.runId === runId)?.state ?? "",
  );

/** One change of the database. */
export type Statement = Effect.Effect<unknown, SqlError.SqlError>;

/** Changes the database file behind the back of the server. */
export const inDatabase = (
  { database }: TestPlace,
  work: (sql: SqlClient.SqlClient) => Statement,
) =>
  Effect.flatMap(SqlClient.SqlClient, work).pipe(
    Effect.provide(NodeSqliteClient.layer({ filename: database, writerWorker: true }), {
      local: true,
    }),
  );

/** A test with a server that is open. */
export const test = <E>(
  name: string,
  work: (
    place: TestPlace,
    server: Handlers,
  ) => Effect.Effect<void, E, FileSystem.FileSystem | Path.Path | Scope.Scope>,
) =>
  it.live(name, () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen((server) => work(place, server));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
