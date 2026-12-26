import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import { migrations as memory } from "@combraton/memory";
import { migrations as runner } from "@combraton/runner";
import { migrations as server } from "@combraton/server";
import { migrations as telegram } from "@combraton/telegram";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Migrator from "effect/sql/Migrator";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerConfig from "../config.ts";

// Each package counts its own changes in a table of its own, so two packages never want one number.
const packages = { server, runner, memory, telegram };
const migrate = Migrator.make({});

const setUp = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`PRAGMA busy_timeout = 5000;`;
  yield* sql`PRAGMA foreign_keys = ON;`;
  yield* sql`PRAGMA journal_mode = WAL;`;
  yield* sql`PRAGMA synchronous = NORMAL;`;
  for (const [name, migrations] of Object.entries(packages)) {
    yield* migrate({
      loader: Migrator.fromRecord(migrations),
      table: `combraton_${name}_migrations`,
    });
  }
}).pipe(Effect.withSpan("combraton.database.setUp"));

/** Opens a database file of ours, makes it if it is not there, and brings its tables up to date. */
export const layerFromPath = (filename: string) =>
  Layer.effectDiscard(setUp).pipe(
    Layer.provideMerge(NodeSqliteClient.layer({ filename, writerWorker: true })),
  );

/**
 * Our own database, beside the one of the app, whose projects and chats it names. Provide it only to
 * our own packages: the app's code uses the same service for its own database.
 */
export const layerDatabase = Layer.unwrap(
  Effect.gen(function* () {
    const { stateDir } = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fs.makeDirectory(stateDir, { recursive: true });
    return layerFromPath(path.join(stateDir, "combraton.sqlite"));
  }),
);
