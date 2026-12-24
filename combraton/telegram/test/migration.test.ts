import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { migrations } from "../src/index.ts";

it.effect("keeps for each message which request it asks about", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* Effect.all(Object.values(migrations), { discard: true });
    const sent = (accountId: string, requestId: string) => sql`
      INSERT INTO telegram_messages (account_id, message_id, run_id, request_id, sent_at)
      VALUES (${accountId}, 7, 'run-1', ${requestId}, '2026-12-24T10:00:00.000Z')
    `;
    yield* sent("42", "request-1");
    // Telegram counts the messages of each account by itself, so two can have the same number.
    yield* sent("43", "request-2");
    expect((yield* Effect.exit(sent("42", "request-3")))._tag).toBe("Failure");
    const rows =
      yield* sql`SELECT account_id, request_id FROM telegram_messages ORDER BY account_id`;
    expect(rows).toEqual([
      { account_id: "42", request_id: "request-1" },
      { account_id: "43", request_id: "request-2" },
    ]);
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
