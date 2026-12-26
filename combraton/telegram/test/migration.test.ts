import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { migrations } from "../src/index.ts";

const layerEmpty = NodeSqliteClient.layer({ filename: ":memory:" });

it.effect("keeps the accounts of a database from before the second change", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* migrations["0001_accounts_and_messages"];
    yield* sql`INSERT INTO telegram_accounts VALUES ('42', 'Ada', 0, '2026-12-24T10:00:00.000Z')`;
    yield* migrations["0002_messages_that_change"];
    expect(yield* sql`SELECT * FROM telegram_accounts`).toEqual([
      {
        account_id: "42",
        name: "Ada",
        allowed: 0,
        first_seen_at: "2026-12-24T10:00:00.000Z",
        allowed_at: null,
        last_update: 0,
        last_update_at: null,
      },
    ]);
  }).pipe(Effect.provide(layerEmpty)),
);

it.effect("keeps for each message what it is about", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* Effect.all(Object.values(migrations), { discard: true });
    const sent = (accountId: string, event: string) => sql`
      INSERT INTO telegram_messages
        (account_id, message_id, work_id, run_id, event, shown_json, can_change, sent_at)
      VALUES (${accountId}, 7, 'work-1', 'run-1', ${event}, '{}', 1, '2026-12-24T10:00:00.000Z')
    `;
    yield* sent("42", "request:1");
    // Telegram counts the messages of each account by itself, so two can have the same number.
    yield* sent("43", "request:2");
    expect((yield* Effect.exit(sent("42", "request:3")))._tag).toBe("Failure");
    const rows = yield* sql`SELECT account_id, event FROM telegram_messages ORDER BY account_id`;
    expect(rows).toEqual([
      { account_id: "42", event: "request:1" },
      { account_id: "43", event: "request:2" },
    ]);
  }).pipe(Effect.provide(layerEmpty)),
);
