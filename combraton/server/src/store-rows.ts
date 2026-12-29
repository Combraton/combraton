// How the rows of our database are read and changed, for every part of the store.
import type { CallError } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { broken } from "./errors.ts";

/** What each function of the store gives. */
export type Answer<A> = Effect.Effect<A, CallError>;

/** For a row that cannot be read. The cause goes to the log. */
export const cannotRead = broken("Combraton could not read its own data.");
/** For a row that cannot be saved. */
export const cannotSave = broken("Combraton could not save its own data.");

/** Reads what can be read. One broken row must not hide all the others. */
export const readEach = <A, E>(
  rows: readonly object[],
  read: (row: unknown) => Effect.Effect<A, E>,
): Effect.Effect<readonly A[]> =>
  Effect.forEach(rows, (row) =>
    read(row).pipe(
      Effect.map((record) => [record]),
      Effect.catch((cause) =>
        Effect.logError("A saved row cannot be read", { cause }).pipe(Effect.as([])),
      ),
    ),
  ).pipe(Effect.map((found) => found.flat()));

/** Changes rows in one go, or not at all. */
export const inOneGo =
  (sql: SqlClient.SqlClient) =>
  <A, R>(steps: Effect.Effect<A, CallError, R>): Effect.Effect<A, CallError, R> =>
    sql.withTransaction(steps).pipe(Effect.catchTags({ SqlError: cannotSave }));
