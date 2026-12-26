import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

const runEvents = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE run_events (
      run_id TEXT NOT NULL,
      number INTEGER NOT NULL,
      at TEXT NOT NULL,
      event TEXT NOT NULL,
      PRIMARY KEY (run_id, number)
    )
  `;
});

/** The tables of the runner, in the order they came. Never change one that was released: add one. */
export const migrations = { "0001_run_events": runEvents };
