import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

const accountsAndMessages = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE telegram_accounts (
      account_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      allowed INTEGER NOT NULL,
      first_seen_at TEXT NOT NULL
    )
  `;
  // Which request a sent message asks about, so that a button under it answers the right one.
  yield* sql`
    CREATE TABLE telegram_messages (
      account_id TEXT NOT NULL,
      message_id INTEGER NOT NULL,
      run_id TEXT NOT NULL,
      request_id TEXT NOT NULL,
      sent_at TEXT NOT NULL,
      PRIMARY KEY (account_id, message_id)
    )
  `;
});

/** The tables of Telegram, in the order they came. Never change one that was released: add one. */
export const migrations = { "0001_accounts_and_messages": accountsAndMessages };
