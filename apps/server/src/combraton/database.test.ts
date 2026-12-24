import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";

import { layerFromPath } from "./database.ts";

const readTables = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql<{ readonly name: string; readonly sql: string }>`
    SELECT name, sql FROM sqlite_schema WHERE type = 'table' ORDER BY name
  `;
  const applied = yield* sql`
    SELECT * FROM combraton_server_migrations
    UNION ALL SELECT * FROM combraton_runner_migrations
    UNION ALL SELECT * FROM combraton_memory_migrations
    UNION ALL SELECT * FROM combraton_telegram_migrations
  `;
  return { tables, applied };
});

it.live("makes our tables, and opening the file again changes nothing", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a data folder é " });
    const file = path.join(folder, "combraton.sqlite");
    const rule = { project_id: "project-1", text: "Always run the tests." };

    const first = yield* Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`INSERT INTO drawing_rules ${sql.insert(rule)}`;
      return yield* readTables;
    }).pipe(Effect.provide(layerFromPath(file)));
    const names = first.tables.map(({ name }) => name);
    expect(names.filter((name) => !name.endsWith("_migrations"))).toEqual([
      "drawing_rules",
      "memories",
      "memory_files",
      "memory_given",
      "memory_uses",
      "project_setups",
      "run_events",
      "runs",
      "telegram_accounts",
      "telegram_messages",
      "templates",
      "works",
    ]);

    yield* Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      expect(yield* readTables).toEqual(first);
      expect(yield* sql`SELECT * FROM drawing_rules`).toEqual([rule]);
    }).pipe(Effect.provide(layerFromPath(file)));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
