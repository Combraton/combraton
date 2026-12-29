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
      "kept_changes",
      "memories",
      "memory_files",
      "memory_given",
      "memory_turned_off",
      "memory_uses",
      "memory_words",
      "memory_words_config",
      "memory_words_content",
      "memory_words_data",
      "memory_words_docsize",
      "memory_words_idx",
      "project_setups",
      "proposals",
      "run_events",
      "run_limits",
      "runs",
      "schedule_times",
      "schedules",
      "telegram_accounts",
      "telegram_messages",
      "templates",
      "work_chats",
      "works",
    ]);

    yield* Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      expect(yield* readTables).toEqual(first);
      expect(yield* sql`SELECT * FROM drawing_rules`).toEqual([rule]);
    }).pipe(Effect.provide(layerFromPath(file)));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("keeps every run of a path, what each round was given, and a dropped memory", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = "2026-12-24T10:00:00.000Z";
    const work = { work_id: "work-1", project_id: "project-1", goal: "", title: "" };
    const from = { started_from_chat: "chat-1", started_from_step: "build" };
    const rest = { origin_json: "{}", drawing_state: "draft", values_json: "{}", sent_back: 0 };
    const times = { archived: 0, created_at: at, updated_at: at };
    yield* sql`INSERT INTO works ${sql.insert({ ...work, ...from, ...rest, ...times })}`;
    const run = { work_id: "work-1", path: "first", input_json: "{}", started_at: at };
    yield* sql`INSERT INTO runs ${sql.insert({ ...run, run_id: "run-1" })}`;
    yield* sql`INSERT INTO runs ${sql.insert({ ...run, run_id: "run-2" })}`;

    const given = { run_id: "run-1", step_id: "build", project_id: "project-1", at };
    yield* sql`INSERT INTO memory_given ${sql.insert({ ...given, round: 1, pack_json: "one" })}`;
    yield* sql`INSERT INTO memory_given ${sql.insert({ ...given, round: 2, pack_json: "two" })}`;
    const packs = yield* sql`SELECT pack_json FROM memory_given ORDER BY round`;
    expect(packs).toEqual([{ pack_json: "one" }, { pack_json: "two" }]);
    expect(yield* sql`SELECT dropped_at FROM memories`).toEqual([]);
  }).pipe(Effect.provide(layerFromPath(":memory:")), Effect.scoped),
);
